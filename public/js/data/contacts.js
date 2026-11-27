const portrait = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=240&q=80`;
export const contacts = [
  { id:'amit', name:'Amit', spokenName:'अमित', relation:'बेटा', image:portrait('photo-1500648767791-00dcc994a43e'), color:'#d7a27b' },
  { id:'priya', name:'Priya', spokenName:'प्रिया', relation:'बेटी', image:portrait('photo-1534528741775-53994a69daeb'), color:'#d69a9c' },
  { id:'raj', name:'Papa', spokenName:'पापा', relation:'परिवार', image:portrait('photo-1506794778202-cad84cf45f1d'), color:'#89a99a' },
  { id:'sunil', name:'Sunil', spokenName:'सुनील', relation:'बेटा', image:portrait('photo-1507003211169-0a1dd7228f2d'), color:'#8f9eb7' },
  { id:'pooja', name:'Pooja', spokenName:'पूजा', relation:'बेटी', image:portrait('photo-1524504388940-b1c1722653e1'), color:'#c88f7b' },
];
export const contactById = id => contacts.find(c => c.id === id) || contacts[0];
