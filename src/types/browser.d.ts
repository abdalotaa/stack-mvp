export {};
declare global {
  interface Window {
    lucide?: { createIcons(): void };
    StackMVPInitialized?: boolean;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}
