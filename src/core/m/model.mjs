// The shapes the strata of the reader hand to each other. Every stratum adds to these records and none reads a field
// that a later stratum writes: the order of the fields below is the order in which they are filled.

/**
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {'face' | 'skill' | 'examples' | 'information' | 'view'} FileClass
 * @typedef {'item' | 'file' | 'entry' | 'package' | 'none' | 'root'} UnitKind
 */

/**
 * A file of F', the state after stage 0. `bytes` is null for an entry whose bytes could not be read (E116).
 * `text` and `lines` are set at stratum 1 for a `.md` file that is no view and whose bytes are UTF-8.
 * @typedef {object} FileRec
 * @property {string} path
 * @property {string} name
 * @property {string} dir
 * @property {boolean} md
 * @property {FileClass} cls
 * @property {Buffer | null} bytes
 * @property {string | null} digest 64 hexadecimal digits, or null when the bytes could not be read
 * @property {string | null} [text]
 * @property {string[]} [lines]
 * @property {import('./lex.mjs').Lexed} [lex]
 */

/**
 * A field line of a field block, with its token in canonical English.
 * @typedef {object} Field
 * @property {string} token
 * @property {string} value
 * @property {number} index the index of its line in the file, from 0
 * @property {number} at where the value starts in the line
 * @property {boolean} repeated a second line of a token that allows one (E221)
 * @property {boolean} refused its value is outside its grammar
 */

/**
 * A thing of the folder: what has (or would have) an `object` line, and the head lines of a face, each its own
 * item. `first` and `last` are lines counted from 1; `index` is the heading's index from 0.
 * @typedef {object} Thing
 * @property {'rule' | 'way' | 'information' | 'passage' | 'table' | 'record' | 'tool' | 'head' | 'example'} kind
 * @property {string} address the address of 3.5, or `<path>:<first line>` for an item that has none
 * @property {boolean} addressed whether `address` is an address a reference can name
 * @property {FileRec} file
 * @property {number} index
 * @property {number} first
 * @property {number} last
 * @property {number} end the index after its last line, before blank lines are trimmed
 * @property {string} title
 * @property {string} slug
 * @property {Field[]} fields
 * @property {Part | null} part the part that holds its file
 * @property {Thing | null} owner the way of working a tool belongs to, the file a passage belongs to
 * @property {Map<string, Thing>} anchors the things a fragment names inside it
 * @property {string} description
 * @property {boolean} followedOnly
 * @property {boolean} hasUseWhen
 * @property {Thing[]} tools
 * @property {Thing[]} passages
 * @property {(import('./table.mjs').Table & { keys?: import('./table.mjs').Key[] }) | null} table the table of a
 *   table passage, with its key columns once checked, or the examples table of a tool
 * @property {import('./effect.mjs').Effect | null} effect
 * @property {string} digest the text digest, `sha256:` and 64 hex
 * @property {Array<{ key: string, value: string, line: number }>} metas
 * @property {string[]} names
 * @property {Ref[]} refs the references written in its lines, filled at stratum 3
 * @property {{ name: { value: string, line: number } | null, description: { value: string, line: number } | null }} [header]
 *   the two values of the header of a skill file
 * @property {number} [titleLine] the line of the title heading of a skill file, counted from 1
 */

/**
 * A part: a folder that holds a face of class `face`, out or not.
 * @typedef {object} Part
 * @property {string} address
 * @property {string} dir
 * @property {FileRec} face
 * @property {string | null} title
 * @property {number} titleIndex
 * @property {number} headEnd the index of the first heading of level 2, or the number of lines
 * @property {number} headLast the last line of the head that is not blank, counted from 1
 * @property {Field[]} fields the head field block
 * @property {Thing[]} heads the head field lines, each an item
 * @property {string} base the value of `BASE:`, or ''
 * @property {boolean} declared
 * @property {{ view: string, lang: string, line: number } | null} views
 * @property {Thing[]} rules
 * @property {Thing[]} ways
 * @property {Array<{ slug: string, line: number }>} sections
 * @property {Map<string, Thing | Part>} anchors
 * @property {Part | null} parent
 * @property {string} digest the digest of the part, `sha256:` and 64 hex
 */

/**
 * A reference as written, and what stratum 3 made of it.
 * @typedef {object} Ref
 * @property {FileRec} file
 * @property {number} index the index of its line, from 0
 * @property {number} from where it starts in the line, in UTF-16 units
 * @property {number} to where it ends
 * @property {string} text as written, decoded for a link
 * @property {string} use `link`, or the canonical token of its field line, or `example`
 * @property {boolean} isLink
 * @property {Thing | Part} source what it is a reference of
 * @property {boolean} carried whether it stands in carried text
 * @property {Thing | 'carried' | 'none'} refusal what a refusal of it puts out (3.1.3, clause 4): an item, nothing
 *   but a notice N408 (carried text), or nothing (the prose of a rule)
 * @property {Thing | null} holder the item whose lines hold it, for the tests of out, null in carried text (the source for a link of a tool
 *   section is its way of working, the holder its tool)
 * @property {Target | null} target what it names, once resolved
 * @property {Finding | null} cause for a dark reference, the finding whose unit holds its target
 * @property {string} address for a dark reference, the address it names
 * @property {string} label
 */

/**
 * What a reference names: a thing, a part, a row of a table, or only an address when the thing is out.
 * @typedef {object} Target
 * @property {string} kind `part`, `rule`, `way`, `information`, `passage`, `table`, `record`, `tool`, `row`, `file`
 * @property {string} address
 * @property {Thing | Part | null} thing
 * @property {string} loc the folder or the file of the thing
 * @property {number} [line] for a row, the line of the row that answers
 */

/**
 * A finding, and the unit it puts out.
 * @typedef {object} Finding
 * @property {string} code
 * @property {string} place
 * @property {string} argument
 * @property {UnitKind} unit
 * @property {string} unitAddress the address of the unit on its `out` line
 * @property {string} stratum `1`, `2`, `3a`, `3b`, `4`
 * @property {FileRec | null} file the file that holds the unit, for an item or a file
 * @property {Thing | null} thing the item, for a unit `item`
 */

/**
 * A thing with every field that its reader does not give set to its empty value.
 * @param {Pick<Thing, 'kind' | 'address' | 'file' | 'index' | 'end' | 'title' | 'slug'> & Partial<Thing>} given
 * @returns {Thing}
 */
export function makeThing(given) {
  return {
    addressed: true, first: given.index + 1, last: given.index + 1, fields: [], part: null, owner: null,
    anchors: new Map(), description: '', followedOnly: false, hasUseWhen: false, tools: [], passages: [],
    table: null, effect: null, digest: '', metas: [], names: [], refs: [],
    ...given,
  };
}
