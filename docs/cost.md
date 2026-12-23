# What translation costs

Quaso is free. You pay your LLM provider for tokens, and your hosting provider if you run a server.
For a game with 1,000 short strings, one language costs a few US cents to a few tens of US cents.

## Estimate a run

The `--dry-run` option counts the strings and estimates the tokens. It asks the LLM for nothing and
needs no API key:

```sh
npx quaso translate --dry-run
```

For a file with 1,000 strings and one language, the output looks like this:

```text
Dry run: nothing was translated.
  de  1000 strings  6006 words

1000 strings (6006 words) in 40 requests: about 66,775 input and 18,901 output tokens.
Of these: 1000 untranslated.
Thinking models use more tokens than this; retries add some too.
```

## Work out the price

Multiply each number of tokens by your model's price for one million tokens. The following table uses
the estimate for 1,000 strings and the prices on 23 December 2026, in US dollars:

| Model             | Input price | Output price | Input cost | Output cost | One language |
| ----------------- | ----------- | ------------ | ---------- | ----------- | ------------ |
| Claude Haiku 5.5  | $0.10       | $0.50        | $0.007     | $0.009      | **$0.02**    |
| Claude Sonnet 5.6 | $2.00       | $10.00       | $0.13      | $0.19       | **$0.32**    |
| Gemini 3.8 Flash  | $0.75       | $3.75        | $0.05      | $0.07       | **$0.12**    |

For example, the input cost of Claude Haiku 5.5 is 66,775 ÷ 1,000,000 × $0.10 = $0.007.

Three details change these numbers:

- Google raises the price of Gemini 3.8 Flash to $1.50 and $7.50 on 1 January 2027. One language then
  costs about $0.24.
- The prices for Claude Haiku 5.5 are for requests of up to 100,000 tokens. The requests in this
  estimate have fewer than 2,000 tokens each.
- The estimate counts four characters as one token. The real number depends on the model and the
  language. Tokens for thinking and for repeated requests come on top.

The default model for a Gemini key, `gemini-flash-latest`, is a name that Google moves to its newest
Flash model. Check the current prices before a large run:
[Claude prices](https://platform.claude.com/docs/en/about-claude/pricing) and
[Gemini prices](https://aistudio.google.com/docs/pricing).

After a run, the CLI prints the tokens it used. A server shows them on the **Usage** page.

## Set a limit

On a server, set **Monthly token budget** in **Settings → AI translation**. Jobs pause when the
project reaches the budget. The CLI has no budget without a server, so set a spending limit with
your LLM provider.

The free tier of the Gemini API has lower limits, and Google uses the text you send there to improve
its products. Google does not use text from the paid tier for that purpose.

## Spend less

- **Translate only changes.** Run `npx quaso translate` without `--retranslate`. Strings that did not
  change cost nothing.
- **Write context files.** For a file without a [context file](context-files.md), the LLM first writes
  a description. The CLI pays for that description on each run that translates the file.
- **Choose a smaller model.** Try one file with a smaller model, and compare the result:

  ```sh
  npx quaso translate --language de --file common.json --retranslate --model claude-haiku-5-5
  ```

- **Reuse translations.** Quaso can copy the translation of an identical string instead of asking the
  LLM. On a server, select **Reuse translations of identical source strings** in
  **Settings → AI translation**. Without one, add `"llm": { "translationMemory": true }` to the
  `settings` field of the [config file](config-file.md#settings).

## Next steps

- **[Choose how to run Quaso](choose-how-to-run.md).** Compare what each way of hosting costs.
- **[Give the LLM context](context-files.md).** Get better translations on the first run.
- **[Run translation jobs](manage-project.md).** Follow jobs, tokens and the budget on a server.
