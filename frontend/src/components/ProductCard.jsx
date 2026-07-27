import { ethers } from 'ethers';
import { resolveImageUrl } from '../utils/storage';

export default function ProductCard({ product, decimals, loading, isConnected, onBuy, onShare, isFarcaster }) {
  const priceFormatted = ethers.utils.formatUnits(product.priceWei, decimals);
  const vendorShort = product.vendor
    ? `${product.vendor.slice(0, 6)}...${product.vendor.slice(-4)}`
    : '—';
  const imageSrc = resolveImageUrl(product.imageURI || product.imageData || '');

  return (
    <article className="product-card">
      {imageSrc && (
        <div className="product-image-wrapper">
          <img
            src={imageSrc}
            alt={product.name}
            className="product-image"
            loading="lazy"
            decoding="async"
            onError={(e) => { e.target.style.display = 'none'; }}
          />
        </div>
      )}
      <div className="product-card-body">
        <div className="product-card-header">
          <h3>{product.name}</h3>
          <span className="nft-badge">NFT #{Number(product.tokenId)}</span>
        </div>
        <p className="product-description">{product.description}</p>
        <p className="product-price">
          <span className="price-amount">{parseFloat(priceFormatted).toFixed(2)}</span>
          <span className="price-currency">cUSD</span>
        </p>
        <p className="product-vendor">👤 {vendorShort}</p>
        <div className="product-actions">
          <button
            type="button"
            disabled={loading || !isConnected}
            onClick={() => onBuy(product.tokenId, product.priceWei)}
            className="btn btn-secondary"
            aria-label={`Buy ${product.name} for ${priceFormatted} cUSD`}
          >
            {loading ? <span className="loading-spinner" aria-hidden /> : '🛍️'} Buy Now
          </button>
          {isFarcaster && (
            <button type="button" onClick={() => onShare(product)} className="btn btn-share">
              📣 Share
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
