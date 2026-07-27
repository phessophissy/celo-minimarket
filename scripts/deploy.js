/**
 * Deploy CeloMiniMarket with the cUSD payment token for the target network.
 *
 * Usage:
 *   npx hardhat run scripts/deploy.js --network celo
 *   npx hardhat run scripts/deploy.js --network alfajores
 *   npx hardhat run scripts/deploy.js --network hardhat
 *
 * Env:
 *   PRIVATE_KEY     — deployer (required on celo/alfajores)
 *   PAYMENT_TOKEN   — optional override of cUSD address
 *   CELO_MAINNET_RPC — optional RPC URL
 */
import hre from 'hardhat';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CUSD = {
  celo: '0x765DE816845861e75A25fCA122bb6898B8B1282a',
  alfajores: '0x874069Fa1Eb16D44d622F2e0Ca25eeA172369bC1',
};

function normalizePrivateKey(key) {
  if (!key) return null;
  const k = key.trim();
  if (!k) return null;
  return k.startsWith('0x') ? k : `0x${k}`;
}

async function main() {
  const network = hre.network.name;
  let paymentToken = process.env.PAYMENT_TOKEN;

  if (!paymentToken) {
    if (network === 'celo') {
      paymentToken = CUSD.celo;
    } else if (network === 'alfajores') {
      paymentToken = CUSD.alfajores;
    } else {
      const Mock = await hre.ethers.getContractFactory('MockERC20');
      const mock = await Mock.deploy('Celo Dollar', 'cUSD');
      await mock.waitForDeployment();
      paymentToken = await mock.getAddress();
      console.log('Mock cUSD (local only):', paymentToken);
    }
  }

  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error('No deployer account. Set PRIVATE_KEY in .env');
  }

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log('Network:       ', network);
  console.log('Deployer:      ', deployer.address);
  console.log('Balance (CELO):', hre.ethers.formatEther(balance));
  console.log('Payment token: ', paymentToken);

  if (network === 'celo' || network === 'alfajores') {
    if (balance === 0n) {
      throw new Error('Deployer has 0 CELO — fund the wallet for gas before deploying.');
    }
  }

  const Market = await hre.ethers.getContractFactory(
    'contracts/CeloMiniMarket.sol:CeloMiniMarket'
  );

  console.log('Deploying CeloMiniMarket...');
  const market = await Market.deploy(paymentToken);
  await market.waitForDeployment();
  const address = await market.getAddress();
  const deployTx = market.deploymentTransaction();
  if (deployTx) {
    console.log('Deploy tx:     ', deployTx.hash);
    await deployTx.wait(2); // a couple confirmations before verify
  }

  console.log('');
  console.log('✅ CeloMiniMarket deployed at:', address);
  console.log('');
  console.log('Verify with:');
  console.log(
    `  npx hardhat verify --network ${network} ${address} ${paymentToken}`
  );
  console.log('');
  console.log('Frontend .env:');
  console.log(`  VITE_MARKET_ADDRESS=${address}`);
  console.log(`  VITE_CUSD_ADDRESS=${paymentToken}`);

  // Persist deploy receipt for later verify (no secrets)
  const outDir = path.join(__dirname, '..', 'deployments');
  fs.mkdirSync(outDir, { recursive: true });
  const receipt = {
    network,
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    address,
    paymentToken,
    deployer: deployer.address,
    deployTxHash: deployTx?.hash ?? null,
    timestamp: new Date().toISOString(),
  };
  const outPath = path.join(outDir, `${network}.json`);
  fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2));
  console.log('Wrote', outPath);
}

// Ensure hardhat accounts see normalized key (dotenv loads as-is)
if (process.env.PRIVATE_KEY) {
  process.env.PRIVATE_KEY = normalizePrivateKey(process.env.PRIVATE_KEY);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
