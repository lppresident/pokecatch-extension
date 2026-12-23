"use strict";

if (!globalThis.pkcShinyOfferStatusInstalled) {
  globalThis.pkcShinyOfferStatusInstalled = true;
  watchShinyOfferStatus(document, window);
}
