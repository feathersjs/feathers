export interface Product {
  title: string
  published: boolean
  shortName: string
  description: string
  longDescription: string
  menuDescription: string
  slug: string
  icon: string
  logo: string
  link: string
  birdImage: string
  planetImage: string
}

export const products: Product[] = [
  {
    title: 'Talon Auth',
    published: true,
    shortName: 'Auth',
    description: 'Add Login to Any Website',
    longDescription:
      "Passwordless sign up, sign in, social logins, and user management even without a server. Works with any framework, any runtime, plain HTML and it's offline-friendly.",
    menuDescription: 'Passwordless logins and user management for any framework',
    slug: 'auth',
    icon: 'feathersdev:talon',
    logo: '/img/logos/talon-auth-white.svg',
    link: 'https://talon.codes',
    birdImage: '/img/bird-yellow.svg',
    planetImage: '/img/planet-yellow.svg'
  },
  {
    title: 'Feathers JS',
    published: true,
    shortName: 'Feathers',
    description: 'The API and real-time application framework',
    longDescription:
      'Feathers is a full-stack web-framework for creating APIs and real-time applications with TypeScript or JavaScript. Feathers can interact with any backend technology, supports many databases out of the box and works with any frontend technology like React, VueJS, Angular, React Native, Android or iOS.',
    menuDescription: 'The API and real-time application framework',
    slug: 'feathers',
    icon: 'feathersdev:feathers',
    logo: '/img/logo-feathers-white.svg',
    link: 'https://feathersjs.com',
    birdImage: '/img/bird-green.svg',
    planetImage: '/img/planet-brown.svg'
  },
  {
    title: 'Pinion',
    published: true,
    shortName: 'Pinion',
    description: 'A flexible code generator and task runner',
    longDescription:
      'Pinion is a flexible task runner and code generator for any language. Using TypeScript, it gives you full flexibility over what you can do with type-safe tasks and templates out of the box.',
    menuDescription: 'A flexible code generator and task runner',
    slug: 'pinion',
    icon: 'feathersdev:pinion',
    logo: '/img/logo-pinion-white.svg',
    link: 'https://pinion.feathers.dev',
    birdImage: '/img/bird-gray.svg',
    planetImage: '/img/planet-green.svg'
  },
  {
    title: 'DaisyUI Kit',
    published: true,
    shortName: 'DaisyUI Kit',
    description: 'Beautiful, accessible Vue components',
    longDescription:
      'DaisyUI Kit provides 141 pre-built Vue components based on DaisyUI, offering developers a collection of accessible, styled UI elements with full TypeScript support, and comprehensive slot-based composition options.',
    menuDescription: 'Beautiful, accessible Vue components',
    slug: 'daisyui-kit',
    icon: 'mingcute:flower-5-fill',
    logo: '/img/logo-daisy-ui-kit-white.png',
    link: 'https://daisyuikit.com',
    birdImage: '/img/bird-gray.svg',
    planetImage: '/img/planet-green.svg'
  }
]

export const publishedProducts = products.filter((product) => product.published)
