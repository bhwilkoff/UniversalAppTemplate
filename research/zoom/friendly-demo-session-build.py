# The friendly gallery/demo session for the Zoom listing (Ben, December 12, 2026:
# no COVID, nothing contested). One Ideas at Play model by Alexis Diamond, a
# question, a one-word question, a group task, a workbook. Written to session.json
# in the shape SessionPlan.clean keeps (assets/session-plan.js).
import json, os
DOGS = 'https://ideasatplay.org/play/do-dogs-make-their-owners-happier-four-study-designs-one-tow-eb965a?v=2'
def deck(*s): return '\n\n---\n\n'.join(s)
parts = [
  {'kind': 'talk', 'title': 'Welcome', 'slides': deck(
    '# How Do We Learn What Makes Us Happy? {.title}\n\nTesting a claim fairly, together\n\n> Welcome everyone. Say hello in the panel, then we will look at one everyday claim and ask how we could test it.'
  )},
  {'kind': 'model', 'title': 'Do dogs make owners happier?', 'url': DOGS, 'together': False},
  {'kind': 'question', 'title': 'Which study?', 'ask': 'choice',
   'prompt': 'Which study would you trust most to show whether dogs make their owners happier?',
   'choices': ['Ask owners and non-owners how happy they are', 'Follow the same people before and after they get a dog', 'Give some people a dog by lottery and compare', 'Compare two towns, one with many dogs']},
  {'kind': 'question', 'title': 'One word', 'ask': 'words',
   'prompt': 'In one word, what makes a good day?', 'choices': []},
  {'kind': 'talk', 'title': 'In your group', 'slides': deck(
    '# In your group {.title}\n\nPick one habit and design a fair way to test whether it helps you learn.\n\n> Five minutes. Choose a habit, decide what you would measure, and say what could fool you.'
  )},
  {'kind': 'workbook', 'title': 'What I noticed', 'blocks': [
    {'type': 'text', 'text': 'Your answers stay with you: press Keep a copy before the meeting ends.'},
    {'type': 'free', 'text': 'What would you want to measure first, and why?'},
    {'type': 'free', 'text': 'Which of your own habits would be easiest to test fairly?'},
    {'type': 'choice', 'text': 'How sure are you that you could design a fair test?', 'choices': ['Very sure', 'Somewhat sure', 'Not yet']},
  ]},
]
session = {'kind': 'human-shaped-session', 'version': 1, 'title': 'How Do We Learn What Makes Us Happy?', 'parts': parts}
here = os.path.dirname(os.path.abspath(__file__))
json.dump(session, open(os.path.join(here, 'session.json'), 'w'), indent=1, ensure_ascii=False)
print('parts:', len(parts))
