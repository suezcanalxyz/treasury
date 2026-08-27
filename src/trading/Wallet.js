import fs from "node:fs";
import { Keypair, Transaction, VersionedTransaction } from "@solana/web3.js";
import { log } from "../logger.js";

export class Wallet {
  constructor(path) {
    this.keypair = this.loadKeypair(path);
  }

  loadKeypair(path) {
    if (!path || !fs.existsSync(path)) {
      log("wallet.error", { error: "missing keypair path", path });
      throw new Error("keypair path missing");
    }
    const raw = fs.readFileSync(path, "utf8");
    const values = JSON.parse(raw);
    const secret = new Uint8Array(values);
    return Keypair.fromSecretKey(secret);
  }

  signTransaction(unsignedBase64) {
    const raw = Buffer.from(unsignedBase64, "base64");
    try {
      const versioned = VersionedTransaction.deserialize(raw);
      versioned.sign([this.keypair]);
      return Buffer.from(versioned.serialize()).toString("base64");
    } catch (versionedError) {
      log("wallet.sign.legacy", {
        warning: "falling back to legacy Transaction",
        error: versionedError?.message ?? null,
      });
    }
    const tx = Transaction.from(raw);
    tx.partialSign(this.keypair);
    return tx.serialize().toString("base64");
  }

  getPublicKey() {
    return this.keypair.publicKey.toBase58();
  }
}
