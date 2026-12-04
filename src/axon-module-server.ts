/**
 * Reusable AXON Module Server
 * 
 * Can be used standalone or embedded in other servers
 */

import express, { Express, Router } from 'express';
import { readFileSync, existsSync } from 'fs';
import { isAbsolute, relative, resolve } from 'path';
import WebSocket from 'ws';
import { createHash } from 'crypto';
import { transformSync } from 'esbuild';
import { assertSafeModuleName, resolveSafeModulePath } from './path-safety';

export interface ModuleDefinition {
  name: string;
  path: string;
  manifest: any;
}

export interface AxonModuleServerConfig {
  port?: number;
  hotReload?: boolean;
  corsOrigin?: string;
  /** Optional root directory confining all registered module paths. */
  modulesDir?: string;
}

export interface SourceDir {
  path: string;
  manifests: Record<string, any>;
}

export class AxonModuleServer {
  private app?: Express;
  private router: Router;
  private wss?: WebSocket.Server;
  private modules: Map<string, ModuleDefinition> = new Map();
  private moduleCache: Map<string, { content: string; hash: string }> = new Map();
  
  constructor(private config: AxonModuleServerConfig = {}) {
    this.router = express.Router();
    this.setupRoutes();
  }
  
  private resolveConfiguredPath(name: string, inputPath: string): string {
    if (typeof inputPath !== 'string' || !inputPath.trim() || inputPath.includes('\0')) {
      throw new Error(`Invalid module path for "${name}"`);
    }
    if (!this.config.modulesDir) {
      return resolve(inputPath);
    }
    const candidate = isAbsolute(inputPath)
      ? relative(resolve(this.config.modulesDir), resolve(inputPath))
      : inputPath;
    return resolveSafeModulePath(this.config.modulesDir, candidate);
  }

  /**
   * Add a module to be served
   */
  addModule(name: string, definition: ModuleDefinition): void {
    assertSafeModuleName(name);
    const safePath = this.resolveConfiguredPath(name, definition.path);
    const normalizedDef: ModuleDefinition = { ...definition, path: safePath };
    this.modules.set(name, normalizedDef);
    
    // Load and cache the module
    if (existsSync(safePath)) {
      const content = readFileSync(safePath, 'utf-8');
      const hash = createHash('md5').update(content).digest('hex');
      this.moduleCache.set(name, { content, hash });
      
      // Update manifest with hash
      normalizedDef.manifest.hash = hash;
    }
  }
  
  /**
   * Register a module to be served (deprecated, use addModule)
   */
  registerModule(name: string, modulePath: string, manifest: any): void {
    assertSafeModuleName(name);
    const safePath = this.resolveConfiguredPath(name, modulePath);
    this.modules.set(name, {
      name,
      path: safePath,
      manifest: {
        ...manifest,
        hash: this.getModuleHash(safePath)
      }
    });
    
    // Load and cache the module
    if (existsSync(safePath)) {
      const content = readFileSync(safePath, 'utf-8');
      const hash = createHash('md5').update(content).digest('hex');
      this.moduleCache.set(name, { content, hash });
    }
  }
  
  /**
   * Add modules from a source directory
   */
  async addSourceDirectory(dir: string, manifests: Record<string, any>): Promise<void> {
    for (const [name, manifest] of Object.entries(manifests)) {
      assertSafeModuleName(name);
      const fileName = name.replace(/-/g, '_') + '.ts';
      const modulePath = resolveSafeModulePath(dir, fileName);
      
      if (existsSync(modulePath)) {
        this.addModule(name, {
          name,
          path: modulePath,
          manifest
        });
      } else {
        console.warn(`Module file not found: ${modulePath}`);
      }
    }
  }
  
  /**
   * Register modules from a directory (deprecated, use addSourceDirectory)
   */
  registerModulesFromDirectory(dir: string, modules: Array<{
    name: string;
    file: string;
    manifest: any;
  }>): void {
    for (const module of modules) {
      assertSafeModuleName(module.name);
      const modulePath = resolveSafeModulePath(dir, module.file);
      this.registerModule(module.name, modulePath, module.manifest);
    }
  }
  
  private getModuleHash(path: string): string {
    if (existsSync(path)) {
      const content = readFileSync(path, 'utf-8');
      return createHash('md5').update(content).digest('hex');
    }
    return '';
  }
  
  private setupRoutes(): void {
    // Enable CORS
    this.router.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', this.config.corsOrigin || '*');
      res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type');
      next();
    });
    
    // Root manifest
    this.router.get('/manifest', (req, res) => {
      const components: any = {};
      
      for (const [name, def] of this.modules) {
        components[name] = {
          path: `/${name}/manifest`,
          description: def.manifest.description
        };
      }
      
      res.json({
        name: 'AXON Module Server',
        version: '1.0.0',
        components
      });
    });
    
    // Module manifests
    this.router.get('/:module/manifest', (req, res) => {
      try {
        assertSafeModuleName(req.params.module);
      } catch {
        return res.status(400).json({ error: 'Invalid module name' });
      }
      const moduleDef = this.modules.get(req.params.module);
      if (!moduleDef) {
        return res.status(404).json({ error: 'Module not found' });
      }
      
      const hostHeader = req.get('host');
      const protocol = req.protocol === 'https' ? 'wss' : 'ws';
      const port = this.config.port || 3000;
      let hotReloadUrl: string | undefined;

      if (this.config.hotReload) {
        if (hostHeader) {
          const [hostname] = hostHeader.split(':');
          const hotReloadPort = port + 1;
          hotReloadUrl = `${protocol}://${hostname}:${hotReloadPort}`;
        } else {
          hotReloadUrl = `${protocol}://localhost:${port + 1}`;
        }
      }

      res.json({
        ...moduleDef.manifest,
        main: `${req.baseUrl}/${req.params.module}/module`,
        hotReload: hotReloadUrl
      });
    });
    
    // Module code
    this.router.get('/:module/module', (req, res) => {
      try {
        try {
          assertSafeModuleName(req.params.module);
        } catch {
          return res.status(400).json({ error: 'Invalid module name' });
        }
        const module = this.moduleCache.get(req.params.module);
        if (!module) {
          return res.status(404).json({ error: 'Module not found' });
        }
        
        // Transpile TypeScript to JavaScript
        const result = transformSync(module.content, {
          loader: 'ts',
          format: 'cjs',
          target: 'es2022',
          keepNames: true,
          sourcemap: 'inline',
          sourcefile: `${req.params.module}.ts`,
          tsconfigRaw: {
            compilerOptions: {
              experimentalDecorators: true,
              emitDecoratorMetadata: true
            }
          }
        });
        
        res.type('application/javascript');
        res.send(result.code);
      } catch (error: any) {
        console.error(`Failed to transpile ${req.params.module}:`, error);
        res.status(500).json({ error: error.message });
      }
    });
    
    // Hot reload info
    if (this.config.hotReload) {
      this.router.get('/ws/hot-reload', (req, res) => {
        const hostHeader = req.get('host');
        const protocol = req.protocol === 'https' ? 'wss' : 'ws';
        const port = (this.config.port || 3000) + 1;
        const url = hostHeader
          ? `${protocol}://${hostHeader.split(':')[0]}:${port}`
          : `${protocol}://localhost:${port}`;
        res.json({
          url,
          protocol: 'hot-reload'
        });
      });
    }
  }
  
  /**
   * Get the Express router to mount in another app
   */
  getRouter(): Router {
    return this.router;
  }
  
  /**
   * Start as standalone server
   */
  async startStandalone(): Promise<void> {
    const port = this.config.port || 3000;
    
    this.app = express();
    this.app.use(this.router);
    
    // Start hot reload WebSocket if enabled
    if (this.config.hotReload) {
      this.wss = new WebSocket.Server({ port: port + 1 });
      console.log(`Hot reload WebSocket on port ${port + 1}`);
    }
    
    this.app.listen(port, () => {
      console.log(`AXON Module Server listening on port ${port}`);
      console.log('\nAvailable modules:');
      for (const [name] of this.modules) {
        console.log(`  - http://localhost:${port}/${name}/manifest`);
      }
    });
  }
  
  /**
   * Notify clients about module updates (for hot reload)
   */
  notifyModuleUpdate(moduleName: string): void {
    if (!this.wss) return;
    
    const notification = JSON.stringify({
      type: 'module-updated',
      module: moduleName,
      timestamp: Date.now()
    });
    
    this.wss.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(notification);
      }
    });
  }
}
