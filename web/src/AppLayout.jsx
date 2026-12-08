/** AppLayout - the shell layout (no BrowserRouter ever in this file). */
import { Routes, Route, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { mountIslands } from './islands.js'
import { islands }      from './AppIslands.jsx'
import Nav from './components/Nav.jsx'
import Footer from './components/Footer.jsx'
import Home from './pages/Home.jsx'
import Why from './pages/Why.jsx'
import What from './pages/What.jsx'
import About from './pages/About.jsx'
import Packs from './pages/Packs.jsx'
import Terms from './pages/Terms.jsx'
import Privacy from './pages/Privacy.jsx'
import Status from './pages/Status.jsx'
import NotFound from './pages/NotFound.jsx'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' })
    const t = setTimeout(() => mountIslands(islands), 0)
    return () => clearTimeout(t)
  }, [pathname])
  return null
}

export default function AppLayout() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <ScrollToTop />
      <Nav />
      <main id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/why" element={<Why />} />
          <Route path="/what" element={<What />} />
          <Route path="/about" element={<About />} />
          <Route path="/packs" element={<Packs />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/status" element={<Status />} />
          {/* add your routes here, one Route per ssr.config.js entry */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </>
  )
}
