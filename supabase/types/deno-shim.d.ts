// Just enough of the Deno runtime for `tsc` to check the Edge Functions from
// Node, without installing Deno. Only what the functions actually use is
// declared; a function that reaches for more fails the check until it is added.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};
