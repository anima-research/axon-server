# AXON Module Server

> **Deprecated / Legacy Package**
>
> `@connectome/axon-server` belongs to the superseded Connectome-TS / AXON architecture. New Connectome development uses standard npm/ESM extensions in [connectome-host](https://github.com/anima-research/connectome-host) and **MCPL v0.5** servers via [`@animalabs/mcpl-core`](https://github.com/anima-research/mcpl-core-ts). This repository is retained for reference and legacy maintenance.

A reusable TypeScript module server for dynamically serving and transpiling modules with hot reload support. Originally built for the Connectome project but usable in any application that needs dynamic module loading.

## Features

- 🚀 On-the-fly TypeScript to JavaScript transpilation using esbuild
- 📦 Module manifest system for versioning and metadata
- 🔄 Hot reload support via WebSocket
- 🗺️ Automatic sourcemap generation for debugging
- 🔧 Configurable CORS support
- 📊 Built-in caching with hash-based versioning
- 🎯 Can be used standalone or embedded in other servers

## Installation

```bash
npm install @connectome/axon-server
```

## Usage

### Standalone Server

```typescript
import { AxonModuleServer } from '@connectome/axon-server';

const server = new AxonModuleServer({
  port: 3000,
  hotReload: true,
  corsOrigin: '*'
});

// Add modules from a directory
await server.addSourceDirectory('/path/to/modules', {
  'my-module': {
    name: 'MyModule',
    version: '1.0.0',
    description: 'Example module',
    componentClass: 'MyComponent',
    moduleType: 'function',
    actions: {
      'doSomething': {
        description: 'Does something',
        parameters: { input: { type: 'string', required: true } }
      }
    }
  }
});

// Start the server
server.listen();
```

### Embedded in Express App

```typescript
import express from 'express';
import { AxonModuleServer } from '@connectome/axon-server';

const app = express();
const axonServer = new AxonModuleServer({ hotReload: true });

// Mount the AXON server at a specific path
app.use('/modules', axonServer.getRouter());

// Add your modules
await axonServer.addModule('my-module', {
  path: '/path/to/my-module.ts',
  manifest: { /* ... */ }
});

app.listen(3000);
```

## Module Format

Modules should export a factory function that returns the module class:

```typescript
// my-module.ts
export function createModule(env: any) {
  class MyModule {
    constructor() {
      // Module initialization
    }
    
    // Module methods...
  }
  
  return MyModule;
}
```

## API

### AxonModuleServer

#### Constructor Options

- `port?: number` - Port to listen on (default: 3000)
- `hotReload?: boolean` - Enable hot reload support (default: false)
- `corsOrigin?: string` - CORS origin configuration (default: '*')

#### Methods

- `addModule(name: string, definition: ModuleDefinition)` - Add a single module
- `addSourceDirectory(dir: string, manifests: Record<string, any>)` - Add modules from a directory
- `getRouter(): Router` - Get Express router for embedding
- `listen(port?: number)` - Start standalone server
- `getWebSocketServer(): WebSocket.Server | undefined` - Get WebSocket server for hot reload

### Module Definition

```typescript
interface ModuleDefinition {
  name: string;
  path: string;
  manifest: any; // Your custom manifest structure
}
```

## Hot Reload

When hot reload is enabled, the server will:

1. Watch for file changes in registered modules
2. Notify connected clients via WebSocket when modules update
3. Serve updated modules with new cache-busting hashes

Clients can connect to the WebSocket endpoint to receive update notifications:

```javascript
const ws = new WebSocket('ws://localhost:3001'); // Default: port + 1
ws.on('message', (data) => {
  const { type, component, timestamp } = JSON.parse(data);
  if (type === 'module-updated') {
    // Reload the module
  }
});
```

## License

MIT
