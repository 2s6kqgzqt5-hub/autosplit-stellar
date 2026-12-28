import {defineConfig} from 'vite';import {resolve} from 'node:path';export default defineConfig({build:{outDir:'fixture-dist',rollupOptions:{input:{fixture:resolve('inbound-fixture.html')}}}});
