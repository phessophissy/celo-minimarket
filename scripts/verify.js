/**
 * Verify CeloMiniMarket on Celoscan.
 *
 * Usage:
 *   npx hardhat run scripts/verify.js --network celo
 *   CONTRACT_ADDRESS=0x... npx hardhat run scripts/verify.js --network celo
 *
 * Reads address from deployments/celo.json if CONTRACT_ADDRESS is unset.
 */
import hre from 'hardhat';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_CUSD = {
  celo: '0x765DE816845861e75A25fCA122bb6898B8B1282a',
  alfajores: '0x874069Fa1Eb16D44d622F2e0Ca25eeA172369bC1',
};

async function main() {
  const network = hre.network.name;
  let address = process.env.CONTRACT_ADDRESS;
  let paymentToken = process.env.PAYMENT_TOKEN;

  const deployPath = path.join(__dirname, '..', 'deployments', `${network}.json`);
  if (fs.existsSync(deployPath)) {
    const saved = JSON.parse(fs.readFileSync(deployPath, 'utf8'));
    address = address || saved.address;
    paymentToken = paymentToken || saved.paymentToken;
    console.log('Loaded deployment from', deployPath);
  }

  if (!address) {
    throw new Error(
      'No contract address. Set CONTRACT_ADDRESS or deploy first (creates deployments/<network>.json).'
    );
  }
  if (!paymentToken) {
    paymentToken = DEFAULT_CUSD[network];
  }
  if (!paymentToken) {
    throw new Error('PAYMENT_TOKEN required for constructor arg');
  }

  console.log('Network:      ', network);
  console.log('Contract:     ', address);
  console.log('Payment token:', paymentToken);
  console.log('Verifying on Celoscan...');

  try {
    await hre.run('verify:verify', {
      address,
      constructorArguments: [paymentToken],
      contract: 'contracts/CeloMiniMarket.sol:CeloMiniMarket',
    });
    console.log('✅ Verified');
    console.log(`https://celoscan.io/address/${address}#code`);
  } catch (err) {
    const msg = err.message || String(err);
    if (msg.toLowerCase().includes('already verified')) {
      console.log('✅ Already verified');
      console.log(`https://celoscan.io/address/${address}#code`);
      return;
    }
    throw err;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
