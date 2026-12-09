# Keeping input values out of error messages

When a variable fails its type, `graphql` `16` writes the whole value into the error message, and `graphql-http` returns that message to the client. A `signIn` whose input carries one unknown field answers with the password in it:

```
Variable "$input" got invalid value { email: "…", password: "<the password>", extra: 1 }; Field "extra" is not defined by type "SignInInput".
```

The engine's `passesThoughError()` does not reach this error, because it is raised before any resolver runs. The message then travels on into whatever records responses: a proxy log, an error tracker on the frontend.

## Mask it in the handler builder

`@openreachtech/renchan` (`2.14.0`) hands `graphql-http` the `formatError` that `GraphqlHttpHandlerBuilder.get:extraCreateHandlerParams` returns. An app subclass returns one that keeps the variable's name and drops its value:

```js
// server/graphql/AppGraphqlHttpHandlerBuilder.js
import {
  GraphQLError,
} from 'graphql'

import {
  GraphqlHttpHandlerBuilder,
} from '@openreachtech/renchan'

const VARIABLE_VALUE_PATTERN = /^(?<variable>Variable "\$[^"]+") got invalid value[\s\S]*$/u

/**
 * GraphQL HTTP handler builder that keeps input values out of error messages.
 */
export default class AppGraphqlHttpHandlerBuilder extends GraphqlHttpHandlerBuilder {
  /** @override */
  static get extraCreateHandlerParams () {
    return {
      formatError: error => this.maskInputValue({
        error,
      }),
    }
  }

  /**
   * Mask the input value a variable error writes into its message.
   *
   * @param {{
   *   error: Error
   * }} params - Parameters.
   * @returns {Error} - The error, its message masked when it carried a variable value.
   */
  static maskInputValue ({
    error,
  }) {
    if (!(error instanceof GraphQLError)) {
      return error
    }

    const matched = VARIABLE_VALUE_PATTERN.exec(error.message)

    if (!matched) {
      return error
    }

    return new GraphQLError(`${matched.groups.variable} got invalid value.`, {
      nodes: error.nodes,
      source: error.source,
      positions: error.positions,
      path: error.path,
    })
  }
}
```

The same request then answers `Variable "$input" got invalid value.`, with its `locations` kept. The masked error keeps no `extensions`, since a scalar that rejects a value may have put the value there. Every other error passes through unchanged, the codes the engine maps included.

## Build every GraphQL server with it

`GraphqlServerBuilder.get:GraphqlHttpHandlerBuilder` names the handler builder, so an app server builder returns the subclass:

```js
// server/graphql/AppGraphqlServerBuilder.js
import {
  GraphqlServerBuilder,
} from '@openreachtech/renchan'

import AppGraphqlHttpHandlerBuilder from './AppGraphqlHttpHandlerBuilder.js'

/**
 * GraphQL server builder of this app.
 */
export default class AppGraphqlServerBuilder extends GraphqlServerBuilder {
  /** @override */
  static get GraphqlHttpHandlerBuilder () {
    return AppGraphqlHttpHandlerBuilder
  }
}
```

Every entry that starts a GraphQL server calls `AppGraphqlServerBuilder.createAsync({ Engine })` where it called `GraphqlServerBuilder`: `server/index.js` ([§8](../SKILL.md#8-wiring-into-serverindexjs)), and the stub-only entry too.

- **The mask holds in every environment.** The variable's name and the error's location are enough to find a mistyped input, and a development database holds passwords people reuse.
- **It covers variables only.** A value written inline in the query document is echoed by validation errors as well, so a client sends every credential as a variable.
- **The WebSocket transport is not covered here.** `graphql-ws` formats its own errors, so an endpoint that serves subscriptions takes no credential in a subscription's variables.
