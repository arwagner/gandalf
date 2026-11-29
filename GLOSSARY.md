# Gandalf

An AI assistant for running tabletop RPG games.

## Language

### Accounts

**User**:
Someone with an account who signs in to Gandalf.
_Avoid_: Account, player (a player is a role in a game, not an account)

### Worlds

**World**:
A setting that games take place in, made up of Elements. Belongs to one User.
_Avoid_: Setting, campaign, game (a campaign is play that happens in a World)

**Element**:
Anything that exists in a World: a character, place, item, idea, and so on. Uses zero or more Templates, and can also have Fields and Facts of its own.
_Avoid_: Entity, thing, entry, object

**Template**:
A reusable description of what some Elements are, such as Wizard or Gulgarian, made up of Fields and Facts. Belongs to one World. An Element can use several Templates at once, and gets its own copy of each one's Fields and Facts when it starts using it.
_Avoid_: Kind, type, category, class

**Field**:
A named, typed slot on a Template or Element, such as Age or Allegiance. Each Element fills in its own value. A Field's type may be a Template, meaning its value is an Element that uses that Template.
_Avoid_: Attribute, property, stat

**Fact**:
A free-form statement about a Template or Element, such as "Secretly fears water".
_Avoid_: Note, trait, detail
