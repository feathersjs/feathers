# Welcome to Feathers

Welcome to the Feathers v6 documentation. Feathers v6 is built around a minimal core of services, hooks and events, has zero runtime dependencies, and uses Web Standard APIs to run on Node.js, Bun, Cloudflare Workers, the browser and React Native. To build your first application, follow the [Quick Start guide](/guides/), or explore the [API reference](/api/#core) below for details on every module and package.

<img style="margin: 2em;" src="/img/bird-comms.png" alt="Getting started">

This section describes all the individual modules and APIs of Feathers.

## Core

Feathers core functionality that works on the client and the server

- [Application](./application) - The main Feathers application API
- [Services](./services) - Service objects and their methods and Feathers specific functionality
- [Hooks](./hooks) - Pluggable middleware for service methods
- [Events](./events) - Events sent by Feathers service methods
- [Errors](./errors) - A collection of error classes used throughout Feathers

## Transports

Expose a Feathers application as an API server

- [HTTP](./http) - Web Standard HTTP handler for Bun, Cloudflare Workers, and Node.js
- [Real-Time](./real-time) - Real-time events and streaming via Server-Sent Events (SSE)
- [Channels](./channels) - Channels are used to send real-time events to clients

## Client

More details on how to use Feathers on the client

- [Usage](./client) - Feathers client usage in Node, React Native and the browser (also with Webpack and Browserify)
- [HTTP](./client/http) - Feathers HTTP client and direct HTTP API server usage
- [Real-Time](./client/sse) - Real-time events via Server-Sent Events
