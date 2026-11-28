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
Anything that exists in a World: a character, place, item, idea, and so on. Every Element has exactly one Kind.
_Avoid_: Entity, thing, entry, object

**Kind**:
The category of an Element, chosen from a fixed list: Character, Location, Item, Faction, Concept, Event, Other.
_Avoid_: Type, category

**Character**:
An Element that is a being who can act: a person, monster, god, animal.
_Avoid_: Person, NPC

**Location**:
An Element that is a place.
_Avoid_: Place

**Faction**:
An Element that is a group of Characters with a shared identity or purpose.
_Avoid_: Group, organization
