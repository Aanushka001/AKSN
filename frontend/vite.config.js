import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const REQUIRED = ['VITE_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // On Render, a missing variable would otherwise build a site that silently
  // calls localhost. Stop the build and say which variable to set instead.
  if (command === 'build' && process.env.RENDER) {
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    const missing = REQUIRED.filter((key) => !env[key] || env[key].includes('your-'))
    if (missing.length > 0) {
      throw new Error(
        `Missing environment variables on Render: ${missing.join(', ')}. ` +
          'Set them in the aksn-web service > Environment, then redeploy (Clear build cache & deploy).',
      )
    }
  }
  return { plugins: [react()] }
})
