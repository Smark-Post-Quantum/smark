import type { Metadata } from "next";
import ChatApp from "@/components/chat/ChatApp";

export const metadata: Metadata = {
  title: "Chat",
  description: "Free AI chat on open models. No wallet, no account; history stays in your browser.",
};

export default function Page() {
  return (
    <>
      {/* the SMARK site's fonts (React hoists these into <head>) */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap" precedence="default" />
      <ChatApp />
    </>
  );
}
