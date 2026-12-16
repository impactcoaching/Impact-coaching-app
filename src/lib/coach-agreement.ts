// The Coach Agreement and Data Processing Agreement that coaches accept when they sign up (/coaches/agreement).
// Plain English, adapted from the draft agreement for the shared app (one London database, card billing).
// Have it checked by a lawyer. When the text changes, bump AGREEMENT_VERSION in lib/coach-billing.ts:
// each coach's acceptance is saved with the version they saw.

export type AgreementSection = { h: string; p: string[] };

export const AGREEMENT_PARTS: { title: string; intro?: string; sections: AgreementSection[] }[] = [
  {
    title: "Part A: Coach Agreement",
    intro:
      "This agreement is between Impact Coaching, run by Adam Nugent as a sole trader in New Zealand (\"we\", \"us\"), and you, the coach signing up (\"you\"). It starts when you tick the box and create your account.",
    sections: [
      {
        h: "1. What we provide",
        p: [
          "1.1 A coaching app for your business, with your name, colours and logo, at your own web address (the \"Service\"). It has a coach side for you and a client side for your clients.",
          "1.2 The Service runs on one shared system for all coaches. Your clients' data is kept separate from every other coach's by access rules in the database itself, so no other coach can see it.",
          "1.3 It includes the shared exercise library and food database. It does not include Impact Coaching's own programme and nutrition templates, clients or marketing.",
          "1.4 We keep the Service running and fix problems within a reasonable time. We don't promise it will always be available or error-free, and we may change features. If a change removes something you rely on, we'll tell you first.",
          "1.5 You're responsible for your own coaching. We provide the software only, and we're not responsible for any programme, plan or advice you give.",
        ],
      },
      {
        h: "2. Free month and fees",
        p: [
          "2.1 On the monthly plan your first month is free. We take your card at sign-up, and nothing is charged until the free month ends. Cancel before then and you pay nothing. The yearly plan has no free month: it is paid in full when you sign up.",
          "2.2 After that the fee is NZ$109 a month, charged monthly in advance, or NZ$1,090 a year, paid in full at sign-up and then yearly in advance, whichever you choose. Payment is by card through our payment provider, Stripe. Your bank converts it if your card isn't in NZ dollars.",
          "2.3 While you stay subscribed, your price stays the same: NZ$109 a month, or NZ$1,090 a year when your year renews. For anyone else, we give at least 30 days' notice of any price change.",
          "2.3a If you cancel, your app stays open to the end of the month or year you've paid for. We don't refund part-used months or years.",
          "2.4 If a payment fails, you have 7 days to update your card. After that your app becomes read only (you and your clients can still sign in and see everything, but nothing new can be saved) until payment goes through. Nothing is deleted.",
          "2.5 The fee doesn't cover your own costs, such as your own domain name, email service or payment provider for your clients.",
        ],
      },
      {
        h: "3. Your responsibilities",
        p: [
          "You agree to: use the Service lawfully and only for your coaching business; keep your sign-in private and use two-step sign-in; tell your clients, in your own privacy notice, that you use the Service and that we host it for you; get any consent you need from your clients, including for health details, photos and videos; not upload anything unlawful or harmful; not copy, resell or reverse engineer the Service; and follow Part B.",
        ],
      },
      {
        h: "4. Ownership",
        p: [
          "4.1 Your data is yours. You own your clients' data and everything you create in the Service. You let us store and use it only to run the Service for you.",
          "4.2 The app is ours. We own the software, design and shared libraries. Nothing here transfers that to you.",
          "4.3 We'll show your name and logo in your app. We won't use your name, logo or clients in our marketing without your written OK.",
        ],
      },
      {
        h: "5. Confidentiality",
        p: ["Each of us keeps the other's confidential information private and uses it only for this agreement. This carries on after the agreement ends."],
      },
      {
        h: "6. Liability",
        p: [
          "6.1 Nothing here limits liability that the law doesn't allow to be limited.",
          "6.2 Neither of us is liable for indirect loss, such as lost profits or goodwill.",
          "6.3 Our total liability to you in any 12 months is limited to the fees you paid us in that time, or NZ$500 if you've paid nothing yet.",
          "6.4 You cover us against claims from your clients about your coaching, or your use of their data outside Part B.",
          "6.5 We're both in business, so the Consumer Guarantees Act 1993 doesn't apply.",
        ],
      },
      {
        h: "7. Ending the agreement",
        p: [
          "7.1 You can cancel any time from Billing in your app. Your plan runs to the end of the month you've paid for, then stops. No refunds for part months.",
          "7.2 We can end it with 30 days' notice, or straight away if you seriously break this agreement and don't put it right within 14 days of being asked.",
          "7.3 When it ends, you can export your clients' data for 30 days. After that we delete it under Part B.",
          "7.4 If we stop providing the Service for any reason, including Impact Coaching closing down, we'll give you at least 30 days' written notice before it stops. During that time your app keeps running, and you can export your clients' data and everything you've created, or ask us to send you a copy (Part B, section 8). This applies however the agreement ends, including under 7.2.",
        ],
      },
      {
        h: "8. General",
        p: [
          "New Zealand law governs this agreement. Changes need agreeing in writing (email is fine), except price changes under 2.3. We may pass this agreement to a company Adam Nugent sets up to run Impact Coaching, if we tell you. We're independent businesses. If any part is invalid, the rest still applies.",
        ],
      },
    ],
  },
  {
    title: "Part B: Data Processing Agreement",
    sections: [
      {
        h: "1. Who's responsible for what",
        p: [
          "1.1 You're the controller: your clients are your clients, and you decide what data is collected and why.",
          "1.2 We're the processor: we store and handle your clients' data (\"Client Data\") only to provide the Service. Under the NZ Privacy Act we hold it as your agent.",
          "1.3 The laws that may apply include the UK GDPR and Data Protection Act 2018, the NZ Privacy Act 2020, the Australian Privacy Act 1988 and US state privacy laws.",
        ],
      },
      {
        h: "2. Your instructions",
        p: [
          "We use Client Data only on your instructions: this agreement and the way you use the Service. We never sell it, use it for our marketing, use it to train AI models, or mix it with Impact Coaching's own client data.",
        ],
      },
      {
        h: "3. Access",
        p: [
          "We can technically see Client Data because we run the system. We only look when we need to: to run or fix the Service, help with a support request you make, investigate a security issue, or meet the law. Only Adam Nugent has access. We keep a record of any access and share it on request.",
        ],
      },
      {
        h: "4. Security",
        p: [
          "Access rules on every table and file, encryption in transit and at rest, private photos and videos shown through short-lived links, two-step sign-in for coaches, restricted admin keys, and weekly encrypted off-site backups. Some Client Data is health data: you need a lawful basis and, where needed, explicit consent for it.",
        ],
      },
      {
        h: "5. Breaches",
        p: [
          "If a breach affects Client Data, we'll tell you without undue delay, within 48 hours where possible, with what we know, and help you meet your own reporting duties. We won't tell your clients or a regulator without talking to you first, unless the law requires it.",
        ],
      },
      {
        h: "6. Where data is kept, and who helps us",
        p: [
          "Client Data is stored in London, UK. We use these subprocessors: Supabase (database, sign-in, file storage; London), Vercel (hosting; London, some logs in the US), Stripe (your subscription to us only, no Client Data), Resend (app emails, US) and Anthropic (AI drafting features if you switch them on, US, no training on the data). We'll give 14 days' notice before adding or replacing one. Transfers outside the UK use a lawful method, such as the UK International Data Transfer Addendum or the UK-US Data Bridge.",
        ],
      },
      {
        h: "7. Helping you",
        p: [
          "You can view, correct, export and delete a client's data yourself. Where you can't, we'll help within 7 days. If a client contacts us directly, we'll pass it to you within 3 working days.",
        ],
      },
      {
        h: "8. When the agreement ends",
        p: [
          "For 30 days you can export Client Data or ask us for a copy. Then we delete it within 30 days and confirm in writing. Backup copies expire on their normal schedule and aren't used in the meantime.",
          "If it ends because we stop providing the Service, you get at least 30 days' notice first (Part A, 7.4), with your app still running, before these 30 days start.",
        ],
      },
    ],
  },
];
