// Card Universe account and cloud-save server (PostgreSQL API). Public addresses only;
// no credentials belong in this file.
//  url:  the account server. Empty runs the site in guest-only mode.
//  home: the game's own address. A copy of the site served anywhere else (the old
//        GitHub Pages address) sends players there with their progress (move-home.js).
// The site on Railway does not use this file: backend/web/serve.js writes its own.
window.CARD_UNIVERSE_API = {
  "url": "https://api.carduniverse.app",
  "home": "https://carduniverse.app/"
};
