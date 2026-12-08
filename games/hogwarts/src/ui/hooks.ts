/* Late-bound functions, so that screens can call the game flow without
   import cycles. main.ts fills them in. */
export const hooks = {
    start: (_isNew: boolean) => {},
    help: () => {},
    refresh: () => {},
}
