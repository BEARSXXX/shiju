import { defineConfig } from '@playwright/test'
// Core parser tests run in Node without a browser or server.
export default defineConfig({testDir:'./tests/unit',testMatch:'file-rules.spec.ts',workers:1,timeout:30000,outputDir:'qa/browser-results/file-rules',reporter:[['list'],['json',{outputFile:'qa/file-rules-results.json'}]]})
