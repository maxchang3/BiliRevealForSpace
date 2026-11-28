import { defineConfig } from 'vite-plus'
import monkey from 'vite-plugin-monkey'
import { compactLiteralLayout } from './build/compact-literal-layout'

const userscriptFile = 'BiliRevealForSpace.user.js'

export default defineConfig({
  build: {
    minify: false,
  },
  plugins: [
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: '哔哩哔哩主页 IP 属地',
        namespace: 'https://maxchang.me',
        description: '在哔哩哔哩个人主页显示 IP 属地。',
        match: ['https://space.bilibili.com/*'],
        icon: 'https://www.bilibili.com/favicon.ico',
        connect: ['app.bilibili.com', 'passport.bilibili.com'],
        noframes: true,
        'run-at': 'document-idle',
      },
      build: {
        fileName: userscriptFile,
      },
    }),
    {
      name: 'format-userscript-artifact',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          const script = Object.values(bundle).find(({ fileName }) => fileName === userscriptFile)
          if (script?.type !== 'chunk') this.error(`Expected userscript chunk ${userscriptFile}`)
          script.code = compactLiteralLayout(script.code)
        },
      },
    },
  ],
  staged: {
    '*': 'vp check --fix',
  },
  fmt: {
    semi: false,
    singleQuote: true,
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    options: { typeAware: true, typeCheck: true },
  },
})
