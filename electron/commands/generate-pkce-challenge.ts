import { app, shell } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { signInWithCustomToken } from "firebase/auth";
import { auth, functionsUrl } from "../utils/firebase";

async function exchangeCode(
  code: string,
  verifier: string,
  redirectUri: string,
) {
  const response = await fetch(`${functionsUrl}/desktopExchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: {
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        platform: process.platform,
      },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });

  const token = (await response.json()).result?.customToken;

  if (!response.ok || typeof token !== "string" || !token) {
    throw new Error("Invalid exchange response");
  }

  return token;
}

export async function generatePKCEChallenge() {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");

  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();

    if (!address || typeof address === "string") {
      throw new Error("No callback port");
    }

    const redirectUri = `http://127.0.0.1:${address.port}/callback`;
    const connectUrl = new URL(
      "/desktop/connect",
      app.isPackaged ? "https://upscayl.org" : "http://localhost:3000",
    );

    connectUrl.search = new URLSearchParams({
      redirect_uri: redirectUri,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();

    return await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Login timed out")),
        300_000,
      );

      server.once("close", () => clearTimeout(timeout));

      let received = false;

      server.on("request", async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");

        const [path, query] = (req.url ?? "").split("?");
        const params = new URLSearchParams(query);
        const code = params.get("code");

        if (
          received ||
          req.method !== "GET" ||
          path !== "/callback" ||
          req.headers.host !== `127.0.0.1:${address.port}` ||
          params.get("state") !== state ||
          (code
            ? !/^[A-Za-z0-9_-]{43}$/.test(code)
            : params.get("error") !== "access_denied")
        ) {
          res.writeHead(400).end("Invalid callback.");

          return;
        }

        received = true;
        clearTimeout(timeout);

        if (!code) {
          res.end("Connection cancelled. You can close this tab.");
          resolve(false);

          return;
        }

        try {
          const token = await exchangeCode(code, verifier, redirectUri);
          await signInWithCustomToken(auth, token);

          res.end("Connection approved. You can close this tab.");
          resolve(true);
        } catch (error) {
          const reason =
            error instanceof Error && "code" in error
              ? error.code
              : "Token exchange or sign-in failed";

          console.error("Desktop login failed:", reason);
          res.writeHead(502).end("Connection failed. Try again from Desktop.");
          reject(new Error("Desktop login failed"));
        }
      });

      shell.openExternal(connectUrl.href).catch(reject);
    });
  } finally {
    server.close();
  }
}
