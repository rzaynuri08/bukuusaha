import '@fontsource-variable/plus-jakarta-sans'
import { createRoot } from 'react-dom/client'
import { App, Guard } from './App'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <Guard>
    <App />
  </Guard>
)
