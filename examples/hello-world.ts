/**
 * Example AXON module
 */

export function createModule(env: any) {
  class HelloWorld {
    private greeting: string = 'Hello';

    constructor() {
      console.log('HelloWorld module initialized');
    }

    async greet(params: { name: string }): Promise<string> {
      return `${this.greeting}, ${params.name}!`;
    }

    setGreeting(greeting: string): void {
      this.greeting = greeting;
    }
  }

  return HelloWorld;
}
