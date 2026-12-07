# Money Tools — static site

Plain HTML/CSS/JS. No build step, no server code. Upload the whole folder to any static host
(Netlify drag-and-drop, GitHub Pages, Cloudflare Pages, or any web server) with `index.html` at the root.

## Files
```
index.html               Homepage
budget-planner.html      Budget Planner
rent-vs-buy.html         Rent vs. Buy
529-calculator.html      529 College Savings Calculator
assets/css/site.css      Shared: colors, header, cards, tooltips, print styles
assets/css/<page>.css    One per page, loaded after site.css
assets/js/site.js        Shared: tooltips + money formatting (load first)
assets/js/<page>.js      One per page
assets/img/              Add renting-illustration.png here (see below)
```

## Before you publish: add the illustration
Rent vs. Buy shows an illustration in the Renting card. Add your image as
`assets/img/renting-illustration.png` — the name is case-sensitive on GitHub Pages.
If you use another name or format, update the `src` on the `<img class="renting-illustration">`
line in `rent-vs-buy.html`. Until it's added, the page hides the image instead of showing a broken icon.
A web-friendly size helps load speed: about 1200px wide is plenty for this spot.

## External resources
- Google Fonts (Inter, Lora). If they fail to load, the pages fall back to system fonts.
- Chart.js 4.4.1 from cdnjs (Rent vs. Buy only). If it fails to load, all numbers still
  calculate and each chart area shows a short note instead.

## Editing
- Colors: the variables at the top of `assets/css/site.css`.
- Info tooltips: add `<span class="info" data-tip="Your text"></span>` right after a label's
  text, separated by `&nbsp;`. `site.js` builds the icon and handles mouse, keyboard, and touch.
- Each page has its own `<title>` and `<meta name="description">` in the `<head>`.

## GitHub Pages
Push this folder to a repository, then Settings → Pages → deploy from your main branch (root).
`index.html` becomes the homepage.

Everything runs in the visitor's browser; nothing they type is sent anywhere.
