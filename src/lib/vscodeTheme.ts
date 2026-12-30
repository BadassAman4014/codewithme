import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const vscodeDarkChrome = EditorView.theme(
  {
    '&': {
      color: '#d4d4d4',
      backgroundColor: '#1f1f1f',
    },
    '.cm-content': {
      caretColor: '#aeafad',
      paddingTop: '10px',
      paddingBottom: '48px',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#aeafad',
      borderLeftWidth: '2px',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: '#264f78',
      },
    '.cm-panels': {
      backgroundColor: '#252526',
      color: '#cccccc',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid #2b2b2b',
    },
    '.cm-panels.cm-panels-bottom': {
      borderTop: '1px solid #2b2b2b',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(234, 92, 0, 0.33)',
      outline: '1px solid rgba(234, 92, 0, 0.5)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(234, 92, 0, 0.55)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(173, 214, 255, 0.14)',
    },
    '&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(0, 120, 212, 0.2)',
      outline: '1px solid #888888',
    },
    '.cm-gutters': {
      backgroundColor: '#1f1f1f',
      color: '#6e7681',
      borderRight: '1px solid #2b2b2b',
      minWidth: '48px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      paddingRight: '12px',
      paddingLeft: '8px',
      fontVariantNumeric: 'tabular-nums',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#cccccc',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#2d2d2d',
      border: '1px solid #3c3c3c',
      color: '#cccccc',
      borderRadius: '2px',
    },
    '.cm-tooltip': {
      border: '1px solid #454545',
      backgroundColor: '#252526',
      color: '#cccccc',
      borderRadius: '2px',
    },
    '.cm-tooltip-autocomplete': {
      '& > ul > li[aria-selected]': {
        backgroundColor: '#04395e',
        color: '#ffffff',
      },
    },
  },
  { dark: true }
);

const vscodeDarkHighlight = HighlightStyle.define([
  { tag: tags.comment, color: '#6a9955', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.self], color: '#569cd6' },
  { tag: [tags.controlKeyword, tags.moduleKeyword], color: '#c586c0' },
  { tag: [tags.atom, tags.bool, tags.null, tags.special(tags.variableName)], color: '#569cd6' },
  { tag: [tags.number, tags.integer, tags.float], color: '#b5cea8' },
  { tag: [tags.string, tags.character, tags.special(tags.string)], color: '#ce9178' },
  { tag: tags.regexp, color: '#d16969' },
  { tag: tags.escape, color: '#d7ba7d' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#4ec9b0' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#dcdcaa' },
  { tag: [tags.definition(tags.variableName), tags.variableName], color: '#9cdcfe' },
  { tag: [tags.propertyName, tags.attributeName], color: '#9cdcfe' },
  { tag: [tags.tagName], color: '#569cd6' },
  { tag: [tags.angleBracket, tags.punctuation, tags.separator], color: '#808080' },
  { tag: [tags.operator, tags.compareOperator, tags.arithmeticOperator], color: '#d4d4d4' },
  { tag: tags.heading, color: '#569cd6', fontWeight: 'bold' },
  { tag: tags.link, color: '#3794ff', textDecoration: 'underline' },
  { tag: tags.invalid, color: '#f14c4c', textDecoration: 'underline wavy' },
]);

const vscodeLightChrome = EditorView.theme(
  {
    '&': {
      color: '#1f1f1f',
      backgroundColor: '#ffffff',
    },
    '.cm-content': {
      caretColor: '#000000',
      paddingTop: '10px',
      paddingBottom: '48px',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#000000',
      borderLeftWidth: '2px',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: '#add6ff',
      },
    '.cm-panels': {
      backgroundColor: '#f3f3f3',
      color: '#1f1f1f',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid #e5e5e5',
    },
    '.cm-panels.cm-panels-bottom': {
      borderTop: '1px solid #e5e5e5',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(234, 92, 0, 0.2)',
      outline: '1px solid rgba(234, 92, 0, 0.45)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(234, 92, 0, 0.35)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(0, 95, 184, 0.045)',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(0, 95, 184, 0.12)',
    },
    '&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(0, 100, 0, 0.1)',
      outline: '1px solid #b9b9b9',
    },
    '.cm-gutters': {
      backgroundColor: '#ffffff',
      color: '#6e7681',
      borderRight: '1px solid #e5e5e5',
      minWidth: '48px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      paddingRight: '12px',
      paddingLeft: '8px',
      fontVariantNumeric: 'tabular-nums',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#0b216f',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#f3f3f3',
      border: '1px solid #cecece',
      color: '#424242',
      borderRadius: '2px',
    },
    '.cm-tooltip': {
      border: '1px solid #c8c8c8',
      backgroundColor: '#f8f8f8',
      color: '#1f1f1f',
      borderRadius: '2px',
    },
    '.cm-tooltip-autocomplete': {
      '& > ul > li[aria-selected]': {
        backgroundColor: '#0060c0',
        color: '#ffffff',
      },
    },
  },
  { dark: false }
);

const vscodeLightHighlight = HighlightStyle.define([
  { tag: tags.comment, color: '#008000', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.self], color: '#0000ff' },
  { tag: [tags.controlKeyword, tags.moduleKeyword], color: '#af00db' },
  { tag: [tags.atom, tags.bool, tags.null, tags.special(tags.variableName)], color: '#0000ff' },
  { tag: [tags.number, tags.integer, tags.float], color: '#098658' },
  { tag: [tags.string, tags.character, tags.special(tags.string)], color: '#a31515' },
  { tag: tags.regexp, color: '#811f3f' },
  { tag: tags.escape, color: '#ee0000' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#267f99' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#795e26' },
  { tag: [tags.definition(tags.variableName), tags.variableName], color: '#001080' },
  { tag: [tags.propertyName, tags.attributeName], color: '#0451a5' },
  { tag: [tags.tagName], color: '#800000' },
  { tag: [tags.angleBracket, tags.punctuation, tags.separator], color: '#616161' },
  { tag: [tags.operator, tags.compareOperator, tags.arithmeticOperator], color: '#1f1f1f' },
  { tag: tags.heading, color: '#0000ff', fontWeight: 'bold' },
  { tag: tags.link, color: '#005fb8', textDecoration: 'underline' },
  { tag: tags.invalid, color: '#cd3131', textDecoration: 'underline wavy' },
]);

export const vscodeDarkTheme: Extension = [
  vscodeDarkChrome,
  syntaxHighlighting(vscodeDarkHighlight),
];

export const vscodeLightTheme: Extension = [
  vscodeLightChrome,
  syntaxHighlighting(vscodeLightHighlight),
];
