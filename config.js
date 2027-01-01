/* Public connection settings for Closing Desk.
   The anon / publishable key is designed to be public: your contacts are protected by your login and
   database row-level security, not by hiding this key.
   NEVER put a service_role key or your database password in this file. */
window.CD_CONFIG = {
  url: "https://rlenqenlkmrskoxockpm.supabase.co",
  anonKey: "sb_publishable_rfWPmIumXAWmMe9ktEX8Yw_BNkggRV8",
  /* Feature switches. tellClaude: the Tell Claude box on Today. It calls Anthropic's paid API, so it stays off
     until the Anthropic key is added in Supabase (README, Tell Claude setup). Change to true to turn it on. */
  features: {
    tellClaude: false,
    /* builderParse: lets Builders read replies with Claude (supabase function parse-builder-reply, same Anthropic key).
       Off = replies are read with simple rules and you review them. See README, Builders. */
    builderParse: false,
    /* wishTranslate: Wishes translates added words with Claude (supabase function translate-wish, same Anthropic key).
       Off = common words are built in, and other words wait for the Mac sender or are typed in. */
    wishTranslate: false,
    /* wishesButton: the New Year wishes button on Home. Off between occasions. The page (wishes.html), the Mac sender and every
       saved choice stay as they are, ready for builder deals (PLN-021) or the next festival. Change to true to show it. */
    wishesButton: false
  }
};
