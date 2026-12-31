/**
 * Runs before the page is taken over, from the root layout, because the browser may offer to install it at any moment,
 * also before React is there to listen. The browser's own little bar is held back; the card or Settings open the offer.
 */
export const CATCH_INSTALL_OFFER = `addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installOffer=e;dispatchEvent(new Event('installchange'))});addEventListener('appinstalled',function(){window.__installOffer=undefined;window.__installed=true;dispatchEvent(new Event('installchange'))})`
