import { domain } from "../template";

export const support = domain(
  "support",
  "Support & Helpdesk",
  "Tickets, SLA policies, replies, canned responses and knowledge base",
  [
    [
      "sla_policy",
      "Response and resolution time targets per priority",
      ["name", "priority", "first_response_minutes:integer", "resolution_minutes:integer", "is_active"],
    ],
    [
      "ticket",
      "A customer support ticket",
      [
        "number:string(32):unique",
        "requester_id:foreign(users):nullOnDelete",
        "assignee_id:foreign(users):nullOnDelete",
        "category_id:nullOnDelete",
        "sla_policy_id:nullOnDelete",
        "subject:string",
        "body",
        "channel:in(web|email|chat|phone|api)",
        "priority",
        "status:in(open|pending|in_progress|resolved|closed)",
        "first_response_at?:timestamp",
        "resolved_at?:timestamp",
        "closed_at?:timestamp",
      ],
      { softDeletes: true },
    ],
    [
      "ticket_comment",
      "A public reply or internal note on a ticket",
      ["ticket_id:cascade", "author_id:foreign(users):nullOnDelete", "body", "is_internal:boolean:default(false)"],
    ],
    ["ticket_tag", "Which tags each ticket has", ["ticket_id:cascade", "tag_id:cascade"], { pivot: true }],
    [
      "canned_response",
      "A reusable reply macro for support agents",
      ["title", "shortcut:string(64):unique", "body", "category_id:nullOnDelete", "is_active"],
    ],
    [
      "kb_article",
      "A self-service knowledge base article",
      [
        "category_id:nullOnDelete",
        "author_id:foreign(users):nullOnDelete",
        "title",
        "slug",
        "summary",
        "body",
        "status:in(draft|published|archived)",
        "helpful_count:integer:default(0)",
        "published_at",
      ],
      { softDeletes: true },
    ],
  ],
);
