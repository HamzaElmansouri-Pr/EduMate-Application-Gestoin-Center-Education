import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isIPv4 } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const execute = promisify(execFile);
async function cli(args) {
  try {
    return (
      await execute("tailscale", args, {
        timeout: 90000,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
      })
    ).stdout;
  } catch (e) {
    throw Error(
      e.code === "ENOENT"
        ? "Tailscale introuvable. Installez et connectez Tailscale sur les appareils du centre."
        : "Vérifiez la connexion Tailscale, MagicDNS, HTTPS et les permissions de certificat.",
    );
  }
}
export function endpoint(status) {
  const host = status.Self?.DNSName?.replace(/\.$/, "").toLowerCase();
  const ip = status.Self?.TailscaleIPs?.find(isIPv4);
  if (
    status.BackendState !== "Running" ||
    !host ||
    !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(host) ||
    !ip ||
    !ip.startsWith("100.") ||
    +ip.split(".")[1] < 64 ||
    +ip.split(".")[1] > 127
  )
    throw Error("Adresse privée Tailscale indisponible.");
  return { host, ip, origin: "https://" + host + ":8443" };
}
export async function mobileServer(start, run = cli) {
  const { host, ip, origin } = endpoint(
    JSON.parse(await run(["status", "--json"])),
  );
  async function certificate() {
    const dir = await mkdtemp(join(tmpdir(), "edu-mobile-"));
    try {
      const cert = join(dir, "cert.pem"),
        key = join(dir, "key.pem");
      await run(["cert", "--cert-file=" + cert, "--key-file=" + key, host]);
      return { cert: await readFile(cert), key: await readFile(key) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const server = start({ origin, ...(await certificate()) });
  const timer = setInterval(async () => {
    try {
      server.setSecureContext({
        ...(await certificate()),
        minVersion: "TLSv1.2",
      });
    } catch {
      console.error("Renouvellement HTTPS indisponible. Vérifiez Tailscale.");
    }
  }, 86400000);
  timer.unref();
  server.once("close", () => clearInterval(timer));
  server.listen(8443, ip, () => console.log("EduMate mobile · " + origin));
  return server;
}
