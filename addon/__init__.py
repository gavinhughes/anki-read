"""Puts a button beside Edit when you review a note made with Anki Read, with a shortcut. It opens the note there, to have it changed."""
import json

from anki.errors import NotFoundError
from aqt import gui_hooks, mw
from aqt.operations import CollectionOp
from aqt.qt import QDesktopServices, QUrl

TAG = "anki-read"  # Anki Read gives it to every note
BLANK = ("#front-of-card-is-blank", "#no-cloze-filter-on-cloze-note-type", "no-cloze-found")  # the help Anki links to on a card without a question
SAYS = "Open this note in Anki Read, to say what’s wrong with it"

# Runs in the bar under the card, which stays the same from one card to the next.
SHOW = """(show => {
  const old = document.getElementById("anki-read"), [left, right] = document.querySelectorAll("#innertable > tbody > tr > td.stat")
  if (!!old === show || !right) return
  if (old) { old.remove(); left.style.width = right.style.width = ""; return }
  const b = document.createElement("button")
  b.id = "anki-read"; b.textContent = "Anki Read"; b.title = %s; b.onclick = () => pycmd("anki-read")
  left.style.whiteSpace = "nowrap"; left.append(b)
  left.style.width = right.style.width = b.getBoundingClientRect().right + "px"  // so the answer buttons stay in the middle
})(%s)"""


def shortcut():
    return (mw.addonManager.getConfig(__name__) or {}).get("shortcut")


def show(card):
    says = f"{SAYS}\nShortcut key: {shortcut()}" if shortcut() else SAYS
    mw.reviewer.bottom.web.eval(SHOW % (json.dumps(says), json.dumps(card.note().has_tag(TAG))))


fixing = None  # the ID of the card whose note was opened in Anki Read last


def pressed(handled, message, context):
    if message != "anki-read":
        return handled
    open_note()
    return (True, None)


def keys(state, shortcuts):
    if state == "review" and shortcut():
        shortcuts.append((shortcut(), open_note))


def open_note():
    global fixing
    card = mw.reviewer.card
    if card and card.note().has_tag(TAG):
        fixing = card.id
        QDesktopServices.openUrl(QUrl(f"anki-read://note/{card.nid}?card={card.ord}"))  # macOS says so if Anki Read isn't there


def changed(changes, handler):
    """The new version of the note may leave the card without a question. Anki Read has warned about that, so the card goes, and the next one is shown."""
    global fixing
    if not fixing or not changes.note_text:
        return
    if handler:  # the change was made in Anki's own windows, so what becomes of the card is up to the person
        fixing = None
        return
    try:
        card = mw.col.get_card(fixing)
    except NotFoundError:
        fixing = None
        return
    if empty(card):
        fixing = None
        CollectionOp(mw, lambda col: col.remove_cards_and_orphaned_notes([card.id])).run_in_background()


def empty(card):
    return any(s in card.render_output(reload=True).question_text for s in BLANK)


gui_hooks.reviewer_did_show_question.append(show)
gui_hooks.state_shortcuts_will_change.append(keys)
gui_hooks.webview_did_receive_js_message.append(pressed)
gui_hooks.operation_did_execute.append(changed)
