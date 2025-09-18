/**
 * AXON Module Template
 * 
 * This shows how AXON modules should be structured to work with the interface system
 */

import type {
  IInteractiveComponent,
  ISpaceEvent,
  IAxonEnvironment,
  IPersistentMetadata,
  IExternalMetadata
} from '@connectome/axon-interfaces';

// Module definition function that receives the environment
export function createModule(env: IAxonEnvironment) {
  const {
    InteractiveComponent,
    persistent,
    external,
    SpaceEvent
  } = env;
  
  // Define the component class
  class MyAxonComponent extends InteractiveComponent {
    // Use decorators from environment
    @persistent
    private myState: string = '';
    
    @external('secret:my.token')
    private token?: string;
    
    // Static metadata for serialization
    static persistentProperties: IPersistentMetadata[] = [
      { propertyKey: 'myState' }
    ];
    
    static externalResources: IExternalMetadata[] = [
      { propertyKey: 'token', resourceId: 'secret:my.token' }
    ];
    
    // Declare available actions
    static actions = {
      'doSomething': {
        description: 'Performs an action',
        parameters: {
          message: { type: 'string', required: true }
        }
      }
    };
    
    constructor() {
      super();
      // Register action handlers
      this.registerAction('doSomething', this.doSomething.bind(this));
    }
    
    async onMount(): Promise<void> {
      // Subscribe to events
      this.element.subscribe('my:event');
    }
    
    async handleEvent(event: ISpaceEvent): Promise<void> {
      await super.handleEvent(event);
      
      if (event.topic === 'my:event') {
        // Handle the event
        this.addFacet({
          id: 'my-event-facet',
          type: 'event',
          content: 'Received my:event'
        });
      }
    }
    
    private async doSomething(params: { message: string }): Promise<void> {
      // Update state
      this.setTrackedProperty('myState', params.message);
      
      // Add a state facet
      this.updateState('my-state', {
        content: `State: ${this.myState}`,
        attributes: {
          message: params.message
        }
      });
      
      // Emit an event
      this.element.emit({
        topic: 'my:action-completed',
        payload: { message: params.message },
        timestamp: Date.now()
      });
    }
  }
  
  // Return the component class
  return MyAxonComponent;
}

// Export metadata for the manifest
export const manifest = {
  name: 'MyAxonComponent',
  version: '1.0.0',
  description: 'Example AXON component',
  componentClass: 'MyAxonComponent',
  actions: {
    'doSomething': {
      description: 'Performs an action',
      parameters: {
        message: { type: 'string', required: true }
      }
    }
  }
};
