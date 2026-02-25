"use client";

import { UpProvider } from "@/components/upProvider";
import { ProfileViewer } from "@/components/ProfileViewer";

export default function Home() {
  return (
    <UpProvider>
      <ProfileViewer />
    </UpProvider>
  );
}
