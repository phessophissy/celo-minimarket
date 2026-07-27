import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useAppKit, useAppKitAccount, useAppKitProvider } from '@reown/appkit/react'
import { ethers } from 'ethers'
import marketArtifact from './abi/CeloMiniMarket.json'
import { getIsFarcasterMiniApp, composeCast, signalReady } from './config/farcaster'
import { detectMiniPay } from './config/minipay'
import {
  Footer, StatsBar, SearchBar, ProductCard,
  ToastContainer, toast, ThemeToggle, NetworkBadge,
  EmptyState, QuickAmounts, CeloParticles,
  ConfirmModal
} from './components'
import {
  validateListingInput,
  saveListDraft,
  loadListDraft,
  clearListDraft,
  resolveImageUrl,
  STORAGE_LIMITS,
} from './utils/storage'
import {
  loadAllActiveProducts,
  refreshActiveProducts,
  purchaseWithCusd,
} from './utils/productLoader'

const MARKET_ADDRESS = import.meta.env.VITE_MARKET_ADDRESS || '0xbaBB78a2110326f45A610608c8b18f24b074244E'
const CUSD_ADDRESS = import.meta.env.VITE_CUSD_ADDRESS || '0x765DE816845861e75A25fCA122bb6898B8B1282a'
const marketAbi = marketArtifact.abi
const CELO_RPC_URL = import.meta.env.VITE_CELO_RPC_URL || 'https://forno.celo.org'

export default function App({ onReady }) {
  const { open } = useAppKit()
  const { address, isConnected } = useAppKitAccount()
  const { walletProvider } = useAppKitProvider('eip155')

  const [products, setProducts] = useState([])
  const [form, setForm] = useState({ name: '', price: '', description: '', imageUrl: '' })
  const [decimals] = useState(18)
  const [loading, setLoading] = useState(false)
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [imagePreview, setImagePreview] = useState(null)
  const [appReady, setAppReady] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('newest')
  const [buyModal, setBuyModal] = useState(null)
  const draftTimer = useRef(null)

  const isFarcasterMiniApp = getIsFarcasterMiniApp()
  const isMiniPay = detectMiniPay()
  const hideConnectBtn = isMiniPay

  const provider = useMemo(() => {
    if (walletProvider) {
      try { return new ethers.providers.Web3Provider(walletProvider) }
      catch (e) { console.error('Provider error:', e) }
    }
    return new ethers.providers.JsonRpcProvider(CELO_RPC_URL)
  }, [walletProvider])

  const getSigner = async () => {
    if (!walletProvider || !isConnected) throw new Error('Connect wallet first')
    return new ethers.providers.Web3Provider(walletProvider).getSigner()
  }

  const market = async () => new ethers.Contract(MARKET_ADDRESS, marketAbi, await getSigner())

  const loadProducts = useCallback(async (opts = {}) => {
    if (!provider) return
    setLoadingProducts(true)
    try {
      const m = new ethers.Contract(MARKET_ADDRESS, marketAbi, provider)
      if (opts.force) {
        const list = await refreshActiveProducts(m)
        setProducts(list)
      } else {
        const { products: list } = await loadAllActiveProducts(m, { useCache: true })
        setProducts(list)
        // Background revalidate
        refreshActiveProducts(m)
          .then((fresh) => setProducts(fresh))
          .catch(() => {})
      }
    } catch (err) {
      console.error('Load error:', err)
      toast('Could not load products from chain', 'error')
      setProducts([])
    } finally {
      setLoadingProducts(false)
    }
  }, [provider])

  useEffect(() => { loadProducts() }, [loadProducts])

  // Auto-connect when running inside MiniPay
  useEffect(() => {
    if (isMiniPay && !isConnected && window.ethereum?.isMiniPay) {
      open({ view: 'Connect' }).catch(() => {})
    }
  }, [isMiniPay, isConnected, open])

  // Restore listing draft once
  useEffect(() => {
    const draft = loadListDraft()
    if (draft?.name || draft?.imageUrl) {
      setForm({
        name: draft.name || '',
        price: draft.price || '',
        description: draft.description || '',
        imageUrl: draft.imageUrl || '',
      })
      if (draft.imageUrl) setImagePreview(resolveImageUrl(draft.imageUrl))
    }
  }, [])

  // Autosave draft (debounced) — never stores base64
  useEffect(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      if (form.name || form.price || form.description || form.imageUrl) {
        saveListDraft(form)
      }
    }, 400)
    return () => clearTimeout(draftTimer.current)
  }, [form])

  useEffect(() => {
    if (!appReady) {
      setAppReady(true)
      signalReady()
      onReady?.()
    }
  }, [appReady, onReady])

  // Add MiniPay class to body for CSS targeting
  useEffect(() => {
    if (isMiniPay) {
      document.body.classList.add('minipay-env')
    }
    return () => document.body.classList.remove('minipay-env')
  }, [isMiniPay])

  const filteredProducts = useMemo(() => {
    let result = [...products]
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      result = result.filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      )
    }
    switch (sortBy) {
      case 'price-low':
        result.sort((a, b) => {
          try { return a.priceWei.sub(b.priceWei).isNegative() ? -1 : 1 } catch { return 0 }
        })
        break
      case 'price-high':
        result.sort((a, b) => {
          try { return b.priceWei.sub(a.priceWei).isNegative() ? -1 : 1 } catch { return 0 }
        })
        break
      case 'name':
        result.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
        break
      case 'newest':
        result.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        break
      default:
        break
    }
    return result
  }, [products, searchQuery, sortBy])

  const shareToFarcaster = async (product) => {
    if (!isFarcasterMiniApp) return
    const text = `Check out "${product.name}" for ${ethers.utils.formatUnits(product.priceWei, decimals)} cUSD on Celo MiniMarket! 🛒`
    const result = await composeCast(text, ['https://celo-minimarket.vercel.app'])
    if (result?.cast) toast('Shared to Farcaster!', 'success')
  }

  const handleImageUrlChange = (url) => {
    setForm(f => ({ ...f, imageUrl: url.trim() }))
    setImagePreview(url ? resolveImageUrl(url.trim()) : null)
  }

  const clearImage = () => {
    setForm(f => ({ ...f, imageUrl: '' }))
    setImagePreview(null)
  }

  const addProduct = async (e) => {
    e.preventDefault()
    if (!isConnected) { toast('Connect your wallet first!', 'warning'); return }

    const check = validateListingInput(form)
    if (!check.ok) { toast(check.error, 'warning'); return }

    const priceWei = ethers.utils.parseUnits(form.price || '0', decimals)
    setLoading(true)
    try {
      const m = await market()
      const tx = await m.addProduct(
        form.name.trim(),
        priceWei,
        form.description.trim(),
        form.imageUrl.trim()
      )
      toast('Transaction sent — confirming...', 'info')
      await tx.wait()
      toast('Product listed as NFT! 🎉', 'success')
      setForm({ name: '', price: '', description: '', imageUrl: '' })
      setImagePreview(null)
      clearListDraft()
      await loadProducts({ force: true })
    } catch (err) {
      toast('Failed to add product: ' + (err.reason || err.message), 'error')
    } finally {
      setLoading(false)
    }
  }

  const confirmBuy = (tokenId, priceWei) => {
    if (!isConnected) { toast('Connect your wallet first!', 'warning'); return }
    const product = products.find(p => Number(p.tokenId) === Number(tokenId))
    setBuyModal({ tokenId, priceWei, product })
  }

  const executeBuy = async () => {
    if (!buyModal) return
    setLoading(true)
    try {
      const signer = await getSigner()
      toast('Approve cUSD if prompted, then confirm purchase...', 'info')
      await purchaseWithCusd({
        signer,
        marketAddress: MARKET_ADDRESS,
        marketAbi,
        cusdAddress: CUSD_ADDRESS,
        tokenId: buyModal.tokenId,
        priceWei: buyModal.priceWei,
      })
      toast('Purchase complete! Paid in cUSD 🎉', 'success')
      setBuyModal(null)
      await loadProducts({ force: true })
    } catch (err) {
      toast('Purchase failed: ' + (err.reason || err.message), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <CeloParticles />
      <ToastContainer />

      <ConfirmModal
        isOpen={!!buyModal}
        title="Confirm Purchase"
        message={
          buyModal
            ? `Buy "${buyModal.product?.name}" for ${ethers.utils.formatUnits(buyModal.priceWei, decimals)} cUSD? You will approve cUSD then complete the purchase.`
            : ''
        }
        onConfirm={executeBuy}
        onCancel={() => setBuyModal(null)}
        loading={loading}
      />

      <div className="app-container" style={{ position: 'relative', zIndex: 1 }}>
        <div className="header">
          <div className="header-content">
            <img src="/logo.svg" alt="Celo MiniMarket" className="header-logo" />
            <h1>Celo MiniMarket</h1>
          </div>
          <div className="header-nav">
            <NetworkBadge isConnected={isConnected} />
            <ThemeToggle />
            {!hideConnectBtn && (
              <button className="btn btn-connect" onClick={() => open()}>
                {isConnected ? `${address?.slice(0, 6)}...${address?.slice(-4)}` : 'Connect Wallet'}
              </button>
            )}
            {hideConnectBtn && isConnected && (
              <span className="minipay-badge">MiniPay ✓</span>
            )}
          </div>
        </div>

        <div className="description-card animate-fadeInUp">
          <h2>Peer-to-Peer Commerce on Celo</h2>
          <p className="description-text">
            List products, receive cUSD payments instantly, and trade as NFTs — all on
            the carbon-negative Celo blockchain. Images use IPFS/HTTPS URIs (not on-chain blobs).
            {isMiniPay ? ' Powered by MiniPay.' : ' No bank account needed.'}
          </p>
        </div>

        <StatsBar products={products} provider={provider} marketAddress={MARKET_ADDRESS} marketAbi={marketAbi} />

        <div className="section animate-fadeInUp">
          <h2>➕ List a Product</h2>
          <form onSubmit={addProduct} className="form">
            <input
              placeholder={`Product Name (max ${STORAGE_LIMITS.MAX_NAME_LENGTH})`}
              maxLength={STORAGE_LIMITS.MAX_NAME_LENGTH}
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              required
            />
            <input
              placeholder="Price (cUSD)"
              type="number"
              step="0.01"
              min="0"
              value={form.price}
              onChange={e => setForm(f => ({ ...f, price: e.target.value }))}
              required
            />
            <QuickAmounts onSelect={(v) => setForm(f => ({ ...f, price: v }))} />

            <div className="image-upload-section">
              <label className="upload-method-toggle">
                <span>Image URI (IPFS or HTTPS — max {STORAGE_LIMITS.MAX_IMAGE_URI_LENGTH} chars)</span>
              </label>
              <input
                type="text"
                placeholder="ipfs://… or https://…"
                value={form.imageUrl}
                onChange={e => handleImageUrlChange(e.target.value)}
                maxLength={STORAGE_LIMITS.MAX_IMAGE_URI_LENGTH}
              />
              <p className="form-hint" style={{ fontSize: '0.85rem', opacity: 0.75, marginTop: 4 }}>
                Production storage: only the URI is written on-chain. Host files on IPFS, Arweave, or a CDN.
              </p>

              {imagePreview && (
                <div className="image-preview-container">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="image-preview"
                    onError={() => toast('Image preview failed — check the URI', 'warning')}
                  />
                  <button type="button" onClick={clearImage} className="btn btn-danger btn-clear-image">✕ Remove</button>
                </div>
              )}
            </div>

            <textarea
              placeholder={`Product Description (max ${STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH})`}
              maxLength={STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH}
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              required
            />
            <button disabled={!isConnected || loading} type="submit" className="btn btn-primary">
              {loading ? <><span className="loading-spinner" /> Listing...</> : '✨ List Product'}
            </button>
          </form>
        </div>

        <div className="section animate-fadeInUp">
          <h2>🛒 Marketplace</h2>
          <SearchBar onSearch={setSearchQuery} onSort={setSortBy} />
          {loadingProducts && products.length === 0 ? (
            <EmptyState icon="⏳" title="Loading products…" subtitle="Reading paginated storage from Celo" />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={searchQuery ? '🔍' : '🛒'}
              title={searchQuery ? 'No matching products' : 'No products listed yet'}
              subtitle={searchQuery ? 'Try a different search term' : 'Be the first vendor — list your product now! 🚀'}
            />
          ) : (
            <div className="products-grid">
              {filteredProducts.map(p => (
                <ProductCard
                  key={Number(p.tokenId)}
                  product={p}
                  decimals={decimals}
                  loading={loading}
                  isConnected={isConnected}
                  onBuy={confirmBuy}
                  onShare={shareToFarcaster}
                  isFarcaster={isFarcasterMiniApp}
                />
              ))}
            </div>
          )}
        </div>

        <Footer />
      </div>
    </>
  )
}

/* integrate MarketPriceTicker into App header */
// Integration logic
