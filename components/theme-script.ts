/** Runs before the page is drawn, so that a dark page never flashes white. Light is the default. */
export const themeScript = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}`;
