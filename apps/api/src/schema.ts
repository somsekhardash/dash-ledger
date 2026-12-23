export const typeDefs = /* GraphQL */ `
  enum Kind { DEBIT CREDIT INVESTMENT }
  enum RecurrenceUnit { DAY WEEK MONTH YEAR }

  type User { id: ID! email: String! name: String timezone: String! }
  type Category { id: ID! name: String! color: String! }

  """A repeating plan. Money is in paise. Dates are yyyy-mm-dd."""
  type Event {
    id: ID!
    name: String!
    kind: Kind!
    categoryId: ID
    tags: [String!]!
    recurrenceUnit: RecurrenceUnit!
    recurrenceInterval: Int!
    startDate: String!
    endDate: String
    defaultAmountPaise: Float
    remindDaysBefore: Int!
    active: Boolean!
    isCardBill: Boolean!
    note: String
  }

  """One payment: planned (paidDate null) or paid. eventId null = one-time expense."""
  type Payment {
    id: ID!
    eventId: ID
    categoryId: ID
    title: String!
    tags: [String!]!
    dueDate: String!
    paidDate: String
    expectedAmountPaise: Float
    amountPaise: Float
    method: String
    note: String
    needsReview: Boolean!
    cardPaymentId: ID
    snoozedUntil: String
  }

  input EventInput {
    name: String!
    kind: Kind = DEBIT
    categoryId: ID
    tags: [String!] = []
    recurrenceUnit: RecurrenceUnit!
    recurrenceInterval: Int = 1
    startDate: String!
    endDate: String
    defaultAmountPaise: Float
    remindDaysBefore: Int = 2
    active: Boolean = true
    isCardBill: Boolean = false
    note: String
  }

  input PaymentInput {
    title: String!
    eventId: ID
    categoryId: ID
    tags: [String!] = []
    dueDate: String!
    paidDate: String
    expectedAmountPaise: Float
    amountPaise: Float
    method: String
    note: String
  }

  type Query {
    health: String!
    me: User!
    categories: [Category!]!
    events: [Event!]!
    payments(from: String, to: String): [Payment!]!
  }

  type Mutation {
    createCategory(name: String!, color: String): Category!
    createEvent(input: EventInput!): Event!
    updateEvent(id: ID!, input: EventInput!): Event!
    deleteEvent(id: ID!): Boolean!
    createPayment(input: PaymentInput!): Payment!
    markPaid(id: ID!, amountPaise: Float!, paidDate: String!, method: String, cardEventId: ID, note: String, nextDueDate: String): Payment!
    setPaymentNote(id: ID!, note: String): Payment!
    snoozePayment(id: ID!, until: String): Payment!
    deletePayment(id: ID!): Boolean!
  }
`;
