/**
 * routes.jsx - the site's client routes, one { path, element } per page.
 *
 * The shell AppLayout renders exactly this list (plus the not-found catch-all),
 * so it is the site's route table. Keep the paths in sync with site.config.js
 * (the sitemap/SSR list) and pages/seo.js (the extra prerender routes).
 *
 * Site-owned: `update` never overwrites this file.
 */
import Home from './Home.jsx'
import Why from './Why.jsx'
import What from './What.jsx'
import About from './About.jsx'
import Packs from './Packs.jsx'
import Status from './Status.jsx'
import Terms from './Terms.jsx'
import Privacy from './Privacy.jsx'

export const routes = [
  { path: '/', element: <Home /> },
  { path: '/why', element: <Why /> },
  { path: '/what', element: <What /> },
  { path: '/about', element: <About /> },
  { path: '/packs', element: <Packs /> },
  { path: '/status', element: <Status /> },
  { path: '/terms', element: <Terms /> },
  { path: '/privacy', element: <Privacy /> },
]
