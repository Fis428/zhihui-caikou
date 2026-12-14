import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './'：打包後可放在任何路徑（公司主機子目錄、展示頁都可以）
// 開發時 /api 與 /photos 轉給本機後端（docker compose 或 uvicorn）
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
      '/photos': 'http://localhost:8000',
    },
  },
});
