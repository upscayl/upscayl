import { app } from "electron";
import { initializeApp } from "firebase/app";
import { initializeAuth, signOut, type User } from "firebase/auth";
import { doc, getFirestore, onSnapshot, updateDoc } from "firebase/firestore";
import { AuthPersistence } from "./auth-persistence";
import { getCloudPricing } from "../../common/calculate-image-credits";
import type { DesktopCredits } from "../../common/types/types";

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
  : "https://main.upscayl-cloud.pages.dev";

export const functionsUrl = `https://us-central1-${cloud.options.projectId}.cloudfunctions.net`;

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
        ...getCloudPricing(profile),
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
