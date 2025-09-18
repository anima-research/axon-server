import { AxonModuleServer } from '../src';
import { join } from 'path';

async function main() {
  // Create server instance
  const server = new AxonModuleServer({
    port: 3000,
    hotReload: true,
    corsOrigin: '*'
  });

  // Add modules manually
  server.addModule('hello-world', {
    name: 'hello-world',
    path: join(__dirname, 'hello-world.ts'),
    manifest: {
      name: 'HelloWorldModule',
      version: '1.0.0',
      description: 'A simple hello world module',
      componentClass: 'HelloWorld',
      moduleType: 'function',
      actions: {
        'greet': {
          description: 'Greet someone',
          parameters: {
            name: { type: 'string', required: true }
          }
        }
      }
    }
  });

  // Or add modules from a directory
  await server.addSourceDirectory(__dirname, {
    'example-module': {
      name: 'ExampleModule',
      version: '1.0.0',
      description: 'Example AXON module',
      componentClass: 'ExampleComponent',
      moduleType: 'function'
    }
  });

  // Start the server
  server.listen();
}

main().catch(console.error);
