import { app } from "electron";
import { initializeApp } from "firebase/app";
import { initializeAuth, signOut, type User } from "firebase/auth";
import { doc, getFirestore, onSnapshot, updateDoc } from "firebase/firestore";
import { getFunctions, httpsCallableFromURL } from "firebase/functions";
import { AuthPersistence } from "./auth-persistence";
import type {
  CloudEstimate,
  CloudEstimateResult,
  DesktopCredits,
} from "../../common/types/types";

const cloud = initializeApp(
  app.isPackaged
    ? {
        projectId: "upscayl-cloud",
        apiKey: "AIzaSyCTNDQrIqcDoP5EqI1mR3MKE8MEvPHuk9w",
      }
    : {
        projectId: "upscayl-cloud-dev",
        apiKey: "AIzaSyA0q4q4XYmktxDq05GOgm8eM1FTaeMb5eE",
      },
  "desktop-cloud",
);

export const auth = initializeAuth(cloud, { persistence: AuthPersistence });
export const desktopDb = getFirestore(cloud);

async function sessionRef(user: User) {
  const { desktopSessionId } = (await user.getIdTokenResult()).claims;
  if (typeof desktopSessionId === "string") {
    return doc(desktopDb, "desktopSessions", desktopSessionId);
  }
}

let stopSession: (() => void) | undefined;
auth.onIdTokenChanged(async (user) => {
  stopSession?.();
  if (!user) return;

  const ref = await sessionRef(user).catch(() => undefined);
  if (!ref || auth.currentUser !== user) return;
  stopSession = onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (
        !snapshot.metadata.fromCache &&
        !snapshot.metadata.hasPendingWrites &&
        (!snapshot.exists() || snapshot.data().status === "revoked") &&
        auth.currentUser === user
      ) {
        void signOut(auth).catch(console.error);
      }
    },
    (error) => console.error("Could not watch desktop session", error.code),
  );
});

export const cloudOrigin = app.isPackaged
  ? "https://upscayl.org"
  : "http://localhost:3000";

export const functionsUrl = app.isPackaged
  ? "https://us-central1-upscayl-cloud.cloudfunctions.net"
  : "http://127.0.0.1:5001/upscayl-cloud-dev/us-central1";

const estimate = httpsCallableFromURL<
  CloudEstimate | { tiersOnly: true },
  CloudEstimateResult
>(getFunctions(cloud), `${functionsUrl}/estimateTaskCredits`, {
  timeout: 10000,
});

export async function estimateTaskCredits(settings: CloudEstimate | null) {
  const user = auth.currentUser;

  if (!user) throw new Error("Sign in to estimate credits.");

  const { data } = await estimate(
    settings
      ? {
          width: settings.width,
          height: settings.height,
          model: settings.model,
          scale: settings.scale,
          enhanceFace: settings.enhanceFace,
          restoreDetails: settings.restoreDetails,
        }
      : { tiersOnly: true },
  );

  const { credits, enhancementCredits } = data;

  if (
    auth.currentUser !== user ||
    (settings &&
      (credits === null || !Number.isSafeInteger(credits) || credits < 1)) ||
    ![enhancementCredits.pro, enhancementCredits.max].every(
      (cost) => Number.isSafeInteger(cost) && cost >= 0,
    )
  ) {
    throw new Error("Cloud estimate unavailable.");
  }

  return data;
}

export async function getDesktopUser() {
  await auth.authStateReady();
  const user = auth.currentUser;
  return {
    user: user && {
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
    },
    secureStorage: AuthPersistence.current?.secureStorage ?? true,
  };
}

export function watchDesktopCredits(
  send: (data: DesktopCredits | null) => void,
) {
  const user = auth.currentUser;

  if (!user) {
    send(null);
    return;
  }

  const stopAuth = auth.onAuthStateChanged((current) => {
    if (current?.uid !== user.uid) {
      send(null);
    }
  });

  const stopCredits = onSnapshot(
    doc(desktopDb, "users", user.uid),
    (snapshot) => {
      const profile = snapshot.data();

      if (!profile) {
        send({ credits: null, canUseEnhancements: false });
        return;
      }

      const status = (
        profile.payment?.subscriptionStatus ||
        profile.payment_ls?.subscriptionStatus ||
        profile.payment_polar?.subscriptionStatus ||
        profile.payment_dodo?.subscriptionStatus
      )?.toLowerCase();

      const needsPaymentFix =
        profile.cancelledByLS === true &&
        !profile.payment_dodo &&
        ["expired", "cancelled"].includes(
          (profile.payment_ls ?? profile.payment_ls_old)?.subscriptionStatus,
        );

      const canUpgrade =
        !profile.subscribed ||
        (profile.payment_ls && !profile.payment_dodo) ||
        ((profile.credits ?? 0) < 1 &&
          ["cancelled", "canceled"].includes(status));

      send({
        credits: (profile.credits ?? 0) + (profile.extraCredits ?? 0),
        planStatus: profile.isOnTrial ? "on trial" : status,
        planAction: needsPaymentFix ? "fix" : canUpgrade ? "upgrade" : "manage",
        canUseEnhancements: Boolean(
          !profile.isOnTrial &&
          (profile.subscribed || profile.extraCredits > 0),
        ),
      });
    },
    () => send({ credits: null, canUseEnhancements: false }),
  );

  return () => {
    stopAuth();
    stopCredits();
  };
}

export async function logoutDesktop() {
  const user = auth.currentUser;
  if (user) {
    // Local sign-out must still work offline.
    const revoke = sessionRef(user).then((ref) => {
      if (ref && auth.currentUser === user) {
        return updateDoc(ref, { status: "revoked" });
      }
    });
    await Promise.race([
      revoke.catch(() => console.warn("Could not revoke desktop session")),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  if (auth.currentUser === user) await signOut(auth);
}
