import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './context/ThemeContext'
import { FORUM_ENABLED } from './config/features'
import { startForumPushNavigation } from './utils/forumPushNavigation'

if (FORUM_ENABLED) startForumPushNavigation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)
