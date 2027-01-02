// The how-to guides: one set of words for the app (components/Guides.jsx,
// opened with openGuide) and the website (scribblegolfclub.com/guides/, built
// from this file by lib/guidePages.js). Pure. Tested in guides.test.js.
// **Bold** marks a button or tab exactly as the app labels it: change it here
// when the app's wording changes. Say "side games", and no prices (App Store).

export const GUIDES_URL = 'https://scribblegolfclub.com/guides/';
export const GUIDE_EVENT = 'scribble:guide';

export const GUIDE_GROUPS = [
  { key: 'play', title: 'Playing' },
  { key: 'run', title: 'Running an event' },
  { key: 'friends', title: 'With your friends' },
];

// Each section: a title, then `steps` (numbered), `items` ([term, words]) or
// `text`. `tip` is an extra line under any of them.
export const GUIDES = [
  {
    slug: 'getting-started',
    group: 'play',
    title: 'Getting started',
    blurb: 'Your account, your handicap index and your first friends.',
    intro: 'Five minutes now, and you’re ready for the first tee.',
    sections: [
      {
        title: 'Set up your profile',
        steps: [
          'Tap **Get started** and enter your email. We email you a code, so there’s no password to remember.',
          'Add your name and pick a username, so friends can find and tag you. Your photo, handicap index and home course are optional.',
          'To change your index later, open **Profile**, tap the menu (three lines) at the top, then **Golf profile**.',
        ],
        tip: 'Your index is the number you type in. Scribble doesn’t work one out for you.',
      },
      {
        title: 'Find your way around',
        items: [
          ['Golf', 'Start rounds, and find your tournaments, leagues and running tabs.'],
          ['Clubs', 'Private groups for your friends, each with its own chat.'],
          ['Feed', 'Photos and videos from the course. Search, notifications and messages are at the top.'],
          ['Profile', 'Your posts, stats and accolades. The menu at the top opens Settings.'],
        ],
      },
      {
        title: 'Get your friends on',
        steps: [
          'Everyone who plays needs their own free Scribble account, so the scores show up on their phone too.',
          'When you add players to a round, tap **Invite someone to Scribble** to send them the app.',
          'Got a 6-character code from an organizer? Tap **Join with code** at the top of **Golf**.',
        ],
      },
    ],
    next: ['casual-rounds', 'join-an-event'],
  },
  {
    slug: 'casual-rounds',
    group: 'play',
    title: 'Casual rounds with side games',
    blurb: 'Score your group, play Nassau, skins and more, and settle up.',
    intro: 'For a normal day out: a few friends, a scorecard and a couple of side games.',
    sections: [
      {
        title: 'Start the round',
        steps: [
          'On **Golf**, tap **Start a round**.',
          '**Course:** search for it and pick your tees.',
          '**Players:** you’re already in. Choose how many are playing, then pick each friend from the list.',
          '**Games:** turn on the ones you want and set what each is worth. Skip them all to just keep score.',
          'Check it over, then tap **Tee off**. The round shows up on every player’s phone.',
        ],
        tip: 'Five or more players? Split them into foursomes. Each group scores itself, and side games can include everyone.',
      },
      {
        title: 'Keep score',
        steps: [
          'On **Scores**, tap each player’s score for the hole. It moves to the next player for you.',
          'Need a bigger number? Tap **More**.',
          'Tap **Next hole**. To fix an earlier hole, tap its number at the top.',
          'Look at **Money** any time to see who’s up, or **Card** for the full scorecard.',
        ],
        tip: 'No signal? Keep going. Scores save on your phone and send when you’re back in range.',
      },
      {
        title: 'Settle up',
        steps: [
          'After the last hole, tap **End round**.',
          'You’ll see what everyone won or lost, and the fewest payments that square it all up.',
          'Pay each other however you like. Scribble never holds or moves money.',
          'Play together often? Tap **+ Add to running tab** and settle later instead.',
        ],
      },
    ],
    next: ['side-games', 'settling-up'],
  },
  {
    slug: 'side-games',
    group: 'play',
    title: 'Side games explained',
    blurb: 'How each game works, in plain English.',
    intro: 'Play one or stack a few. Scribble keeps track of all of them from the same scores.',
    sections: [
      {
        title: 'The games',
        items: [
          ['Nassau', 'Three matches in one: the front 9, the back 9 and all 18. Win more holes than the other side to win each one. 2 to 6 players.'],
          ['Skins', 'The lowest score on a hole, all alone, wins the skin. If it’s tied, the skin carries to the next hole. 2 or more players.'],
          ['Match play', 'Win holes, not strokes. Whoever wins more holes wins the match. 2 to 6 players.'],
          ['Stroke play', 'Lowest total wins. Collect from each player you beat, or put in an entry and pay the top places.'],
          ['Stableford', 'Points on every hole instead of strokes: bogey 1, par 2, birdie 3, eagle 4. Most points wins. A blow-up hole can’t ruin your day.'],
          ['Wolf', 'The wolf changes every hole. After the tee shots, the wolf picks a partner or goes alone for double. Going alone before anyone hits is triple. Exactly 4 players.'],
          ['Vegas', 'Teams of two put their scores together, low one first: a 4 and a 5 make 45. The lower number wins the difference. A birdie flips the other team’s number. Exactly 4 players.'],
        ],
      },
      {
        title: 'Words you’ll see',
        items: [
          ['Net and gross', 'Gross is what you shot. Net takes off your handicap strokes, so players of any level can play each other.'],
          ['Strokes off the low man', 'The best player in the group plays off zero, and everyone else gets the difference.'],
          ['Press', 'A new match that starts partway through a nine, usually when you’re losing. Auto-press starts one for you.'],
          ['Carryover', 'A tied skin rolls onto the next hole, so that hole is worth more.'],
        ],
      },
      {
        title: 'Not sure what to play?',
        items: [
          ['Two players', 'Nassau or match play.'],
          ['Three players', 'Skins or Stableford.'],
          ['Four players', 'A 2 vs 2 Nassau, or Wolf if you want something different every hole.'],
          ['A bigger group', 'Skins or Stableford with everyone in.'],
        ],
      },
    ],
    next: ['casual-rounds', 'settling-up'],
  },
  {
    slug: 'settling-up',
    group: 'play',
    title: 'Settling up and running tabs',
    blurb: 'Who pays whom, now or later.',
    intro: 'Scribble does the math and keeps the tally. It never holds or moves money, so you pay each other directly.',
    sections: [
      {
        title: 'Settle after the round',
        steps: [
          'Open the round and tap **Money**.',
          '**Who pays whom** lists the fewest payments that square everyone up.',
          'Open **Game breakdown** to see where each dollar came from.',
          'Tap **Share results** to send it to the group.',
        ],
      },
      {
        title: 'Keep a running tab',
        steps: [
          'When the round is over, tap **+ Add to running tab**. Do it once, and it counts for everyone who played.',
          'Your tabs are at the bottom of **Golf** under **Running tabs**. Plus means they owe you, minus means you owe them.',
          'When a friend pays you, open their tab and tap **Mark paid**, for all of it or part.',
        ],
        tip: 'Only the person getting paid can mark it paid, so ask your friend to mark it once you’ve paid them.',
      },
      {
        title: 'Added a round by mistake?',
        text: 'Tap **Take it off the tab** on the round’s settle-up. Whoever added it can do that in the first 24 hours.',
      },
    ],
    next: ['casual-rounds', 'side-games'],
  },
  {
    slug: 'join-an-event',
    group: 'play',
    title: 'Playing in a league or tournament',
    blurb: 'Join, find your tee time and enter your scores.',
    intro: 'Someone else is running it. Here’s all you need to do.',
    sections: [
      {
        title: 'Join',
        steps: [
          'Open the link your organizer sent, or tap **Join with code** at the top of **Golf** and type the 6-character code.',
          'If you were added for you, tap **Accept** on **Golf**.',
          'If the organizer turned on sign-up, tap **Sign me up** to take a spot.',
        ],
        tip: 'Joined but it says you’re following along? Ask the organizer to add you as a player.',
      },
      {
        title: 'On the day',
        steps: [
          'The round is right at the top of **Golf**, with your tee time. Tap **Tee off**.',
          'Enter scores for your own group. Any player in the group can do it.',
          'Tap **Leaderboard** to see how everyone’s doing, live.',
          'Want side games with your foursome too? Tap **Money** and add them. They don’t change the leaderboard.',
          'Lost a club? Tap **⋯**, then **Send an alert**. Pick a group or everyone, and it pops up on their screen while they have the round open.',
        ],
      },
      {
        title: 'When you finish',
        steps: [
          'After the last hole, tap **Review card** and check every number. Tap a score to fix it.',
          'If two people kept score and don’t match, the hole is marked in red. Agree on one score.',
          'Tap **Submit scores**.',
        ],
        tip: 'Once the organizer marks the round final, players can’t change scores. Ask them if something’s wrong.',
      },
    ],
    next: ['casual-rounds', 'side-games'],
  },
  {
    slug: 'tournaments',
    group: 'run',
    title: 'Run a tournament',
    blurb: 'One day or a whole weekend, with a live leaderboard.',
    intro: 'Create it, get players in, set the groups, and let everyone score from their own phones.',
    sections: [
      {
        title: 'Create it',
        steps: [
          'On **Golf**, tap **Tournaments**, then **Create a tournament**.',
          'Say how many players and how many rounds. A good guess is fine.',
          'Pick a day, course and tees for each round.',
          'Pick the format: stroke play, Stableford or match play. For match play, see the Ryder Cup guide.',
          'Choose singles, or teams of 2, 4 or 8.',
          'Name it and tap **Create tournament**. Handicaps, payouts and flights are optional, and you can change them later.',
        ],
      },
      {
        title: 'Get players in',
        steps: [
          'Fastest: on **Players**, open **Online sign-up** and turn on **Let players sign up**. Share the link, and the field fills itself.',
          'Or tap **Add Scribble members** to add people yourself.',
          'In a club? Open its chat, tap **+**, then **Share a tournament**. Everyone gets a card with an I’m in button.',
        ],
      },
      {
        title: 'Set up each round',
        steps: [
          'Open **Set up**. There’s a tab for each round, with a check mark once it’s ready.',
          'Under **Pairings**, pick how to group players, then tap **Make pairings**. You can move anyone after.',
          'Add **Tee times**, or a **Shotgun start**.',
          'Want skins or payouts just for that round? Turn on its side games there too.',
        ],
      },
      {
        title: 'On the day',
        steps: [
          'Players tap **Tee off** and score their own group. The leaderboard updates by itself.',
          'Under **Board**, turn on the **Live leaderboard link** so family can follow without an account. It has a big screen view for the clubhouse TV.',
          'Need everyone’s attention, like for weather? Open the round, tap **⋯**, then **Send an alert**.',
          'When every group has submitted, open the round, tap **Manage**, then **Mark round final**.',
        ],
        tip: 'Playing it again next year? Turn on **We play it every year** to keep past champions and lifetime records.',
      },
    ],
    next: ['ryder-cup', 'leagues'],
  },
  {
    slug: 'ryder-cup',
    group: 'run',
    title: 'Run a Ryder Cup',
    blurb: 'Two teams, head-to-head matches, one trophy.',
    intro: 'A Ryder Cup is a tournament with two teams. Each round is a set of matches, and each match is worth points.',
    sections: [
      {
        title: 'Create it',
        steps: [
          'On **Golf**, tap **Tournaments**, then **Create a tournament**.',
          'Set the players, rounds and courses.',
          'For the format, choose **Match play**. Then pick how each round is played and what each match is worth.',
          'Name your two teams, pick their colors and tap **Create tournament**.',
        ],
      },
      {
        title: 'Pick a format for each round',
        items: [
          ['Four-ball', '2 vs 2. Everyone plays their own ball, and the best score on each team counts.'],
          ['Scramble', '2 vs 2. Both players hit, the team picks the better shot, and both play from there.'],
          ['Foursomes', '2 vs 2, also called alternate shot. One ball per team, taking turns.'],
          ['Singles', '1 vs 1. The classic last round.'],
          ['Split round', 'Different formats on different holes, like a scramble for the first 6 and singles for the last 6.'],
        ],
      },
      {
        title: 'Set the teams and matches',
        steps: [
          'Open **Set up**, then **Teams**, and put each player on a side.',
          'Open a round’s tab and pick who plays whom under **Set the matches**.',
          'The foursomes come from the matches by themselves. Add tee times if you want them.',
        ],
      },
      {
        title: 'Follow it live',
        text: 'The board shows points for each team, a projected total and every match hole by hole. A win earns the match’s points and a tie splits them. Tap a match to see its scorecard.',
      },
    ],
    next: ['tournaments', 'side-games'],
  },
  {
    slug: 'leagues',
    group: 'run',
    title: 'Run a league',
    blurb: 'A season of rounds, standings, fees and playoffs.',
    intro: 'Set it up once, then each round takes a few minutes.',
    sections: [
      {
        title: 'Create it',
        steps: [
          'On **Golf**, tap **Leagues**, then **Create a league**. Each page asks one thing; tap **Next** to move on.',
          'Say how many players, then pick singles, teams or two big teams.',
          'Pick how each round is scored, net or gross, and how the season is won.',
          'Handicaps, payouts and playoffs already have a sensible answer. Change them or keep going.',
          'Under **Name it and check it**, give it a name and tap **Create league**.',
        ],
        tip: 'You can change most of this later from the options menu: **Edit format and settings**.',
      },
      {
        title: 'Ways to win the season',
        items: [
          ['Season points', 'Points for where you finish each round, with bigger rounds worth more if you like. You can count only each player’s best weeks.'],
          ['Season total', 'Stableford points added up, or the lowest average score for stroke play.'],
          ['Win / loss record', 'For match play leagues.'],
        ],
      },
      {
        title: 'Add your players',
        steps: [
          'Open **Members** and share the invite code, or turn on **Online sign-up** and send the link.',
          'Or tap **Add Scribble members** to add people yourself.',
          'Collecting a season fee? Open **League fees** to track who has paid. Only organizers see it, and players pay you directly.',
        ],
      },
      {
        title: 'Write your league rules',
        steps: [
          'Open the league and tap **League rules**, then **Answer the questions**: white stakes, gimmes, mulligans, pace and more. Skip any you don’t need.',
          'Tap **See the draft**. Change any wording, or tap **Add a rule** to write your own.',
          'Tap **Save rules**. Everyone in the league can read them.',
        ],
        tip: 'Format, scoring and payouts are on the page already, straight from your settings. Tap **Edit rules** any time to change yours.',
      },
      {
        title: 'Every round',
        steps: [
          'Open **Rounds**, tap **Add round**, and pick the day, course and tees.',
          'Open the round and tap **Manage** to make the pairings and tee times.',
          'Players score from their phones. When everyone’s in, tap **Mark round final**. Only final rounds count in the standings.',
        ],
      },
      {
        title: 'Finish the season',
        steps: [
          'With playoffs on, open **Playoffs** and tap **Start playoffs** once every regular round is final.',
          'For next year, open **Seasons & records** and tap **Start a new season**. Your members, invite code and past champions all carry over.',
        ],
        tip: 'Easier on a computer: sign in at scribblegolfclub.com to schedule a whole season at once or paste in your player list.',
      },
    ],
    next: ['tournaments', 'join-an-event'],
  },
  {
    slug: 'clubs',
    group: 'friends',
    title: 'Clubs and group chat',
    blurb: 'A private place for your golf friends to plan and talk.',
    intro: 'A club is a free, private group with one chat. Only the people in it can see it.',
    sections: [
      {
        title: 'Start a club',
        steps: [
          'Open **Clubs** and tap **Create a club**.',
          'Give it a name and pick your friends.',
          'To add more people later, tap **Invite** at the top of the chat. Anyone in the club can.',
        ],
      },
      {
        title: 'Plan a round',
        steps: [
          'In the chat, tap **+**, then **Share a casual round**.',
          'Pick the course, day, tee time and number of spots.',
          'Everyone taps in or out. When it fills up, the next people go on a wait list.',
        ],
      },
      {
        title: 'More in the chat',
        items: [
          ['Tag someone', 'Type @ and pick their name. They’re told even if they’ve turned off club chats.'],
          ['Polls', 'Tap **+**, then **Create a poll**.'],
          ['Tournaments and leagues', 'Share one you run, and people sign up from the card.'],
          ['React, reply or pin', 'Press and hold a message. Swipe it right to reply.'],
          ['Photos and videos', 'Tap the picture button next to the message box.'],
        ],
        tip: 'Too many alerts? Open Settings, then **Notifications**, and turn off **Club chats**.',
      },
    ],
    next: ['feed-and-profile', 'casual-rounds'],
  },
  {
    slug: 'feed-and-profile',
    group: 'friends',
    title: 'Posts, friends and your stats',
    blurb: 'Share the good shots, and choose who sees what.',
    intro: 'The feed is all golf: your friends, the courses you play and a few shots worth bragging about.',
    sections: [
      {
        title: 'Post a photo or video',
        steps: [
          'Open **Feed** or **Profile** and tap **+** at the top.',
          'Choose your photos and videos and write a caption. Type @ to tag someone.',
          'To tag friends in a photo, tap **Tag people**, tap the person, then pick their name.',
          'Tag the course so your post shows on its page, then tap **Share**.',
        ],
        tip: 'Tagged in a photo and don’t want to be? Tap the photo, then your own name, to take it off.',
      },
      {
        title: 'Find people and courses',
        text: 'Tap the magnifier on **Feed**. Search a golfer to follow or message them, or a course to see everyone’s photos and ratings.',
      },
      {
        title: 'Your stats',
        text: 'Your profile adds up the rounds you finish: averages, best round, birdies, eagles and more. It fills in by itself as you play.',
      },
      {
        title: 'Choose who sees what',
        steps: [
          'Open **Profile** and tap the menu (three lines) at the top.',
          '**Account privacy** makes your account private, so only followers you accept see your posts.',
          '**Handicap index** and **Stats** let you hide either one.',
          '**Notifications** has a switch for each kind of alert.',
        ],
      },
    ],
    next: ['clubs', 'getting-started'],
  },
];

export const guideBySlug = (slug) => GUIDES.find((g) => g.slug === slug) ?? null;
export const guideUrl = (slug) => (guideBySlug(slug) ? `${GUIDES_URL}${slug}/` : GUIDES_URL);

// "Tap **Tee off**." -> [{ text: 'Tap ' }, { text: 'Tee off', bold: true }, { text: '.' }]
export const richParts = (s) =>
  s
    .split('**')
    .map((text, i) => ({ text, bold: i % 2 === 1 }))
    .filter((p) => p.text);

// Open a guide over whatever is on screen; no slug = the list of guides.
export function openGuide(slug = null) {
  globalThis.dispatchEvent?.(new CustomEvent(GUIDE_EVENT, { detail: { slug } }));
}
