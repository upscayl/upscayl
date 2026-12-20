import { app } from "electron";
import { initializeApp } from "firebase/app";
import { initializeAuth, signOut } from "firebase/auth";
import { doc, getFirestore, onSnapshot } from "firebase/firestore";
import { AuthPersistence } from "./auth-persistence";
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
export const functionsUrl = app.isPackaged
  ? "https://us-central1-upscayl-cloud.cloudfunctions.net"
  : "http://127.0.0.1:5001/upscayl-cloud-dev/us-central1";

export async function getDesktopUser() {
  await auth.authStateReady();
  const user = auth.currentUser;
  return {
    user: user && { displayName: user.displayName, email: user.email },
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

      send({
        credits: profile
          ? (profile.credits ?? 0) + (profile.extraCredits ?? 0)
          : null,
        canUseEnhancements: Boolean(
          profile &&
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
  await signOut(auth);
}
