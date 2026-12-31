/*
 * ============================================================
 *  ZAITOON ASHRAF IT PARK — TOUR DATA (Outside + Ground, 1st and 2nd Floor)
 *  This is the ONLY file you normally need to edit.
 * ============================================================
 *
 *  floors (called "parks" below)  →  rooms (for the building overview)  +  places (one 360° photo each)  →  arrows / info points
 *
 *  FLOOR fields:  id, lift (button text: G, 1, 2 ...) or mark (a sign instead of a letter), name, subtitle, picture (id of the place shown on the home screen, otherwise the first), firstScene, rooms, scenes
 *                 A floor with  scenes: []  shows "Coming soon".
 *  ROOM fields:   id, name, type (Lab, Training, Office ... : the overview counts these by itself), enter (the place the 360° view opens at), text
 *                 at: [x, z]     where its pin stands in the 3D building: x from -6 (masjid side) to 6 (IT Park door side), z from -5 (back) to 4.6 (street).
 *                                Read from the photos, no floor plan was available yet.
 *                 r: 1.3         how big the light on its floor is
 *  PLACE fields:  id, title, image (packed photo .js), thumb, start { yaw, pitch, hfov }, hotspots
 *                 room: "<room id>"      optional: the room of this floor it belongs to
 *                 limit: [left, right]   optional: how far the visitor may turn, for a photo with a person behind the camera
 *                 landing: true          optional: a place on the stairs, half a floor above its own floor ("below": half a floor under it)
 *                 outdoor: true          optional: a place outside the building
 *                 night: "<place id>"    optional: the same spot photographed at night. The Day / Night button changes between the two
 *                 nightNear: "<place id>"  optional: no night photo here, the button goes to this one close by
 *  ARROW:         { type: "link", to: "<place id>", yaw: 90, pitch: -8, label: "Lab" }
 *                 Arrows lie flat on the floor. For a door add  mount: "wall".
 *                 The sign on it follows the label (Stairs, Lab, Reception ...). To choose it yourself add
 *                 icon: "stairs" (or door, forward, gate, computer, sofa, prayer, kids ... see SIGNS in tour.js).
 *                 targetYaw: 90          optional: where the visitor looks after the walk
 *                 then: "<place id>"     optional: do not stop there, walk straight on to this next place
 *                 stay: true             optional: the walk ends there; the picture stands still until the visitor moves it
 *  INFO POINT:    { type: "info", yaw: -40, pitch: 2, title: "...", text: "..." }
 *
 *  Photos:           photos.json says which camera photo belongs to which place. Run  python make-photos.py,
 *                    then  python make-phone.py,  then  node build.mjs  (one-file tour) or  node build-web.mjs  (website).
 *  Find yaw/pitch:   open the tour with ?edit at the end of the address,
 *                    click the spot, press "Copy arrow".
 *  Check:            node check-tour.mjs
 */

window.TOUR_DATA = {
  title: "Zaitoon Ashraf IT Park — Virtual Tour",
  brandName: "Saylani IT",
  logo: "img/logo-saylani-it.png",  // Saylani IT Training logo (white wordmark, for dark backgrounds)
  accent: "blue",                  // the one accent colour of the whole tour: "blue" or "green"
  nadirPatch: 13,                  // paints the floor over the tripod at the bottom of each photo (0 = off)

  kiosk: {
    eyebrow: "Saylani IT · Karachi",
    title: "Zaitoon Ashraf IT Park",
    subtitle: "Turn the building, choose a floor and walk through it in 360°.",
    buildingSign: "img/sign-zaitoon.png",  // the sign on the glass of the 3D building
    doorSigns: "img/sign-doors.png",       // the boards above its three doors
    homeScene: "o-street",         // photo behind the home screen
    gateScene: "o-it-park",        // what the button "Main entrance" opens
    // places the guided tour stops at, in this order (leave out to visit every place)
    tour: [
      "o-street", "o-front", "o-it-park",
      "g-lobby", "g-transactions", "g-masjid-foyer", "g-prayer-hall", "g-mihrab",
      "1f-reception", "1f-bootcamp", "1f-booths", "1f-hex-tables", "1f-teamwork", "1f-tree-lounge", "1f-coffee", "1f-conference", "1f-manager", "1f-trainer",
      "2f-lobby", "2f-waiting", "2f-tree", "2f-play", "2f-lab-back", "2f-lab"
    ],
    // the numbers in the building overview. They are counted from the floors below: "floors", "rooms", "places" or a type of room
    stats: [
      { count: "floors", one: "Floor", many: "Floors" }, { count: "rooms", one: "Space", many: "Spaces" }, { count: "Lab", one: "Lab", many: "Labs" },
      { count: "Training", one: "Training area", many: "Training areas" }, { count: "Office", one: "Office", many: "Offices" }, { count: "places", one: "360° view", many: "360° views" }
    ],
    idleSeconds: 90                // back to the home screen after this many seconds without a touch
  },

  defaultPark: "outside",

  parks: [
    {
      id: "outside",
      mark: "gate",
      name: "Outside",
      subtitle: "Street · three entrances",
      picture: "o-front",
      firstScene: "o-street",
      scenes: [
        {
          id: "o-road",
          title: "Road View",
          image: "photos/o-road.jpg?v=7e35a4da",
          thumb: "thumbs/o-road.jpg?v=4a77c2ab",
          outdoor: true,
          limit: [-75, 125],
          start: { yaw: 0, pitch: 14, hfov: 90 },
          hotspots: [
            { type: "link", to: "o-street", yaw: -3, pitch: -12, label: "Street View", targetYaw: -2 },
            { type: "info", yaw: -3, pitch: 26, title: "Zaitoon Ashraf IT Park", text: "The sign on the glass reads: Zaitoon Ashraf IT Park by Saylani.\nGround floor: IT Park entrance, Saylani Transactions, Zaitoon Ashraf Masjid\n1st floor: bootcamp area, conference room, offices\n2nd floor: lab and waiting area" }
          ]
        },
        {
          id: "o-street",
          title: "Street View",
          image: "photos/o-street.jpg?v=ce0ca67f",
          thumb: "thumbs/o-street.jpg?v=4d36670c",
          outdoor: true,
          limit: [-110, 115],
          start: { yaw: -2, pitch: 16, hfov: 105 },
          hotspots: [
            { type: "link", to: "o-front", yaw: 0, pitch: -14, icon: "forward", label: "Front of the Building", targetYaw: -2 },
            { type: "link", to: "o-road", yaw: 88, pitch: -10, icon: "road", label: "Road View", targetYaw: 0 }
          ]
        },
        {
          id: "o-front",
          title: "Front of the Building",
          image: "photos/o-front.jpg?v=5bdd4b50",
          thumb: "thumbs/o-front.jpg?v=e83c48e8",
          outdoor: true,
          limit: [-78, 95],
          start: { yaw: -2, pitch: 16, hfov: 110 },
          hotspots: [
            { type: "link", to: "o-transactions", yaw: -16, pitch: -10, icon: "forward", label: "Saylani Transactions", targetYaw: -2 },
            { type: "link", to: "o-masjid", yaw: -45, pitch: -9, icon: "prayer", label: "Masjid", targetYaw: 0 },
            { type: "link", to: "o-it-park", yaw: 42, pitch: -11, icon: "door", label: "IT Park", targetYaw: 0 },
            { type: "link", to: "o-street", yaw: 84, pitch: -14, icon: "road", label: "Street View", targetYaw: -2 }
          ]
        },
        {
          id: "o-it-park",
          title: "IT Park Entrance",
          image: "photos/o-it-park.jpg?v=bcfabaa2",
          thumb: "thumbs/o-it-park.jpg?v=df6f1546",
          outdoor: true,
          start: { yaw: 0, pitch: 10, hfov: 95 },
          hotspots: [
            { type: "link", to: "g-entrance", yaw: -2, pitch: 4, mount: "wall", label: "IT Park", targetYaw: 0 },
            { type: "link", to: "o-transactions", yaw: -95, pitch: -10, icon: "forward", label: "Saylani Transactions", targetYaw: -108 },
            { type: "link", to: "o-street", yaw: -140, pitch: -12, icon: "road", label: "Street View", targetYaw: -2 },
            { type: "info", yaw: 0, pitch: -22, title: "Ramp", text: "A ramp leads up to the IT Park door, so it can be reached without steps." }
          ]
        },
        {
          id: "o-transactions",
          title: "Saylani Transactions Entrance",
          image: "photos/o-transactions.jpg?v=94a16717",
          thumb: "thumbs/o-transactions.jpg?v=3e192792",
          outdoor: true,
          start: { yaw: -2, pitch: 10, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-transactions", yaw: -3, pitch: -4, mount: "wall", icon: "reception", label: "Saylani Transactions", targetYaw: 56 },
            { type: "link", to: "o-masjid", yaw: -75, pitch: -12, icon: "prayer", label: "Masjid", targetYaw: -88 },
            { type: "link", to: "o-it-park", yaw: 72, pitch: -8, icon: "forward", label: "IT Park", targetYaw: 85 },
            { type: "link", to: "o-street", yaw: 165, pitch: -10, icon: "road", label: "Street View", targetYaw: -2 }
          ]
        },
        {
          id: "o-masjid",
          title: "Masjid Entrance",
          image: "photos/o-masjid.jpg?v=cc08347e",
          thumb: "thumbs/o-masjid.jpg?v=cb644bf1",
          outdoor: true,
          start: { yaw: 0, pitch: 14, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-masjid-foyer", yaw: -2, pitch: -4, mount: "wall", icon: "prayer", label: "Zaitoon Ashraf Masjid", targetYaw: 0 },
            { type: "link", to: "o-transactions", yaw: 92, pitch: -10, icon: "forward", label: "Saylani Transactions", targetYaw: 105 },
            { type: "link", to: "o-street", yaw: 122, pitch: -12, icon: "road", label: "Street View", targetYaw: -2 }
          ]
        }
      ]
    },
    {
      id: "ground",
      lift: "G",
      name: "Ground Floor",
      subtitle: "Lobby · Transactions · Masjid",
      picture: "g-lobby",
      firstScene: "g-lobby",
      rooms: [
        { id: "lobby", name: "IT Park Lobby", type: "Entrance", at: [4.4, 2.6], r: 1.3, enter: "g-lobby", text: "The way in to the IT Park, with the stairs to the upper floors." },
        { id: "transactions", name: "Saylani Transactions", type: "Reception", at: [-0.1, 2.6], r: 1.7, enter: "g-transactions", text: "Reception desk and waiting seats, with a door of its own on the street." },
        { id: "foyer", name: "Masjid Foyer", type: "Masjid", at: [-4, 2.7], r: 1.1, enter: "g-masjid-foyer", text: "Entrance of the Zaitoon Ashraf Masjid from the street." },
        { id: "prayer", name: "Prayer Hall", type: "Masjid", at: [0.6, -2.4], r: 2.3, enter: "g-prayer-hall", text: "The large prayer hall behind the foyer, with white columns and the mihrab." },
        { id: "wudu", name: "Wudu Area", type: "Masjid", at: [-5.4, 0.2], r: 0.9, enter: "g-wudu", text: "Place for ablution beside the masjid foyer." }
      ],
      scenes: [
        {
          id: "g-entrance",
          title: "IT Park Door",
          image: "photos/g-entrance.jpg?v=0ab1eac3",
          thumb: "thumbs/g-entrance.jpg?v=d481973d",
          room: "lobby",
          start: { yaw: 10, pitch: 2, hfov: 95 },
          hotspots: [
            { type: "link", to: "g-lobby", yaw: 0, pitch: -18, icon: "forward", label: "Lobby", targetYaw: 40 },
            { type: "link", to: "g-stairs-foot", yaw: 22, pitch: -6, mount: "wall", label: "Stairs", targetYaw: 5 },
            { type: "link", to: "o-it-park", yaw: 180, pitch: -12, icon: "exit", label: "Exit", targetYaw: 178 }
          ]
        },
        {
          id: "g-lobby",
          title: "IT Park Lobby",
          image: "photos/g-lobby.jpg?v=b57de610",
          thumb: "thumbs/g-lobby.jpg?v=6984b823",
          room: "lobby",
          start: { yaw: 60, pitch: 4, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-entrance", yaw: 167, pitch: -3, mount: "wall", label: "IT Park Door", targetYaw: -180 },
            { type: "link", to: "g-transactions", yaw: -131, pitch: -2, mount: "wall", icon: "reception", label: "Saylani Transactions", targetYaw: 20 },
            { type: "link", to: "g-stairs-foot", yaw: 140, pitch: -25, icon: "stairs", label: "Stairs", targetYaw: 0 },
            { type: "info", yaw: 85, pitch: 25, title: "TOMORROW", text: "(noun) a mystical land where 99% of all human productivity, motivation and achievement is stored." }
          ]
        },
        {
          id: "g-stairs-foot",
          title: "Stairs to the 1st Floor",
          image: "photos/g-stairs-foot.jpg?v=ff4a3400",
          thumb: "thumbs/g-stairs-foot.jpg?v=67c6c639",
          room: "lobby",
          start: { yaw: 0, pitch: 2, hfov: 95 },
          hotspots: [
            { type: "link", to: "g-stairs", yaw: 0, pitch: 2, mount: "wall", icon: "stairs", label: "Stairs up", targetYaw: 35 },
            { type: "link", to: "g-lobby", yaw: -75, pitch: -14, icon: "forward", label: "Lobby", targetYaw: -60 },
            { type: "link", to: "g-entrance", yaw: -155, pitch: -4, mount: "wall", label: "IT Park Door", targetYaw: -158 },
            { type: "info", yaw: 88, pitch: 39, title: "KAACIB", text: "The plaque reads: This building is professionally managed and maintained by KAACIB." }
          ]
        },
        {
          id: "g-stairs",
          title: "Stairs · Ground to 1st Floor",
          image: "photos/g-stairs.jpg?v=bda32fab",
          thumb: "thumbs/g-stairs.jpg?v=b82c9f42",
          landing: true,
          start: { yaw: 35, pitch: 6, hfov: 95 },
          hotspots: [
            { type: "link", to: "1f-reception", yaw: 20, pitch: 2, mount: "wall", icon: "stairs", label: "1st Floor", targetYaw: -5 },
            { type: "link", to: "g-stairs-foot", yaw: -35, pitch: -20, mount: "wall", icon: "stairs", label: "Ground Floor", targetYaw: -110 },
            { type: "info", yaw: 55, pitch: 38, title: "GRIND", text: "(verb) Hard, focused work, done consistently over a period of time." }
          ]
        },
        {
          id: "g-transactions",
          title: "Saylani Transactions",
          image: "photos/g-transactions.jpg?v=8f96cba3",
          thumb: "thumbs/g-transactions.jpg?v=59a51528",
          room: "transactions",
          start: { yaw: 5, pitch: 0, hfov: 100 },
          hotspots: [
            { type: "link", to: "o-transactions", yaw: -124, pitch: -3, mount: "wall", icon: "exit", label: "Exit", targetYaw: 177 },
            { type: "link", to: "g-lobby", yaw: 109, pitch: -2, mount: "wall", label: "IT Park Lobby", targetYaw: 49 },
            { type: "info", yaw: 75, pitch: 0, title: "Reception desk", text: "The desk of Saylani Transactions, with waiting seats in front of it." }
          ]
        },
        {
          id: "g-masjid-foyer",
          title: "Masjid Foyer",
          image: "photos/g-masjid-foyer.jpg?v=6bebbdc9",
          thumb: "thumbs/g-masjid-foyer.jpg?v=b820223b",
          room: "foyer",
          start: { yaw: 10, pitch: 6, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-masjid-doors", yaw: 9, pitch: -2, mount: "wall", icon: "prayer", label: "Prayer Hall Doors", targetYaw: 8 },
            { type: "link", to: "g-wudu", yaw: -13, pitch: -1, mount: "wall", icon: "water", label: "Wudu Area", targetYaw: 0 },
            { type: "link", to: "o-masjid", yaw: 180, pitch: -10, icon: "exit", label: "Exit", targetYaw: 178 }
          ]
        },
        {
          id: "g-wudu",
          title: "Wudu Area",
          image: "photos/g-wudu.jpg?v=236ee580",
          thumb: "thumbs/g-wudu.jpg?v=e051b76c",
          room: "wudu",
          start: { yaw: 0, pitch: 4, hfov: 90 },
          hotspots: [
            { type: "link", to: "g-masjid-doors", yaw: 68, pitch: -2, mount: "wall", icon: "prayer", label: "Prayer Hall Doors", targetYaw: 10 },
            { type: "link", to: "g-masjid-foyer", yaw: 140, pitch: -14, icon: "forward", label: "Masjid Foyer", targetYaw: 167 }
          ]
        },
        {
          id: "g-masjid-doors",
          title: "Prayer Hall Doors",
          image: "photos/g-masjid-doors.jpg?v=662b0802",
          thumb: "thumbs/g-masjid-doors.jpg?v=24fc3a9f",
          room: "foyer",
          start: { yaw: 20, pitch: 4, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-prayer-entrance", yaw: -1, pitch: -2, mount: "wall", icon: "prayer", label: "Prayer Hall", targetYaw: 0 },
            { type: "link", to: "g-masjid-foyer", yaw: -172, pitch: -6, icon: "forward", label: "Masjid Foyer", targetYaw: -171 },
            { type: "link", to: "g-wudu", yaw: -52, pitch: -4, mount: "wall", icon: "water", label: "Wudu Area", targetYaw: 0 }
          ]
        },
        {
          id: "g-prayer-entrance",
          title: "Prayer Hall Entrance",
          image: "photos/g-prayer-entrance.jpg?v=ab060913",
          thumb: "thumbs/g-prayer-entrance.jpg?v=dc8ddc01",
          room: "prayer",
          start: { yaw: 10, pitch: 4, hfov: 95 },
          hotspots: [
            { type: "link", to: "g-prayer-hall", yaw: 5, pitch: -14, icon: "prayer", label: "Prayer Hall", targetYaw: 47 },
            { type: "link", to: "g-masjid-doors", yaw: 180, pitch: -14, icon: "door", label: "Prayer Hall Doors", targetYaw: 179 }
          ]
        },
        {
          id: "g-prayer-hall",
          title: "Prayer Hall",
          image: "photos/g-prayer-hall.jpg?v=e5f981f2",
          thumb: "thumbs/g-prayer-hall.jpg?v=3692a8b9",
          room: "prayer",
          start: { yaw: 30, pitch: 10, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-prayer-centre", yaw: 25, pitch: -12, icon: "forward", label: "Middle of the Hall", targetYaw: 15 },
            { type: "link", to: "g-prayer-entrance", yaw: -133, pitch: -4, mount: "wall", label: "Hall Entrance", targetYaw: -175 }
          ]
        },
        {
          id: "g-prayer-centre",
          title: "Prayer Hall · Middle",
          image: "photos/g-prayer-centre.jpg?v=904f78e4",
          thumb: "thumbs/g-prayer-centre.jpg?v=2459b153",
          room: "prayer",
          start: { yaw: -10, pitch: 8, hfov: 100 },
          hotspots: [
            { type: "link", to: "g-mihrab", yaw: -5, pitch: -12, icon: "prayer", label: "Mihrab", targetYaw: 22 },
            { type: "link", to: "g-prayer-hall", yaw: -165, pitch: -8, icon: "forward", label: "Back of the Hall", targetYaw: -155 }
          ]
        },
        {
          id: "g-mihrab",
          title: "Mihrab",
          image: "photos/g-mihrab.jpg?v=0a199b3c",
          thumb: "thumbs/g-mihrab.jpg?v=0a0f4ca7",
          room: "prayer",
          start: { yaw: -15, pitch: 8, hfov: 95 },
          hotspots: [
            { type: "link", to: "g-prayer-centre", yaw: -158, pitch: -10, icon: "forward", label: "Middle of the Hall", targetYaw: 175 },
            { type: "info", yaw: 12, pitch: 9, title: "Mihrab", text: "The mihrab of the prayer hall." }
          ]
        }
      ]
    },
    {
      id: "first",
      lift: "1",
      name: "1st Floor",
      subtitle: "Bootcamp area · Offices",
      picture: "1f-hex-tables",
      firstScene: "1f-reception",
      rooms: [
        { id: "reception", name: "Reception", type: "Reception", at: [4.6, 2.9], r: 1.3, enter: "1f-reception", text: "Reception of the 1st floor, between the stairs and the bootcamp area." },
        { id: "bootcamp", name: "Bootcamp Area", type: "Training", at: [-0.6, 1.6], r: 2.4, enter: "1f-bootcamp", text: "Open learning floor: window booths, hexagon tables, team desks, teamwork corner, tree lounge and coffee bar." },
        { id: "conference", name: "Conference Room", type: "Meeting", at: [-4.4, -1.8], r: 1.3, enter: "1f-conference", text: "Glass-walled meeting room beside the tree lounge." },
        { id: "manager", name: "Manager Room", type: "Office", at: [0.5, -4], r: 1, enter: "1f-manager", text: "Office behind the glass wall at the back of the floor." },
        { id: "trainer", name: "Trainer Room", type: "Office", at: [2.9, -4], r: 1, enter: "1f-trainer", text: "Office of the trainers, next to the manager room." },
        { id: "kitchen", name: "Kitchen", type: "Service", at: [-3.6, -4.2], r: 0.8, enter: "1f-kitchen", text: "Small kitchen off the office lounge." },
        { id: "washroom", name: "Washroom", type: "Service", at: [-5.2, -4.2], r: 0.8, enter: "1f-washroom", text: "Washroom off the office lounge." }
      ],
      scenes: [
        {
          id: "1f-reception",
          title: "1st Floor Reception",
          image: "photos/1f-reception.jpg?v=83a30a99",
          thumb: "thumbs/1f-reception.jpg?v=03c1c9f5",
          room: "reception",
          start: { yaw: -5, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-bootcamp-door", yaw: 35, pitch: -2, mount: "wall", icon: "computer", label: "Bootcamp Area", targetYaw: 3 },
            { type: "link", to: "g-stairs", yaw: 92, pitch: -18, mount: "wall", icon: "stairs", label: "Ground Floor", targetYaw: -35 },
            { type: "link", to: "1f-stairs", yaw: 128, pitch: 2, mount: "wall", icon: "stairs", label: "2nd Floor", targetYaw: 0 },
            { type: "info", yaw: -97, pitch: -2, title: "Saylani Online Academy", text: "The standee reads: Our mission is Qur'an for everyone, every where.\nCourses on it: Qaida, Nazra Quran, Hifz ul Quran, Tarjama tul Quran, Tafseer ul Quran, Farz Uloom." }
          ]
        },
        {
          id: "1f-stairs",
          title: "Stairs to the 2nd Floor",
          image: "photos/1f-stairs.jpg?v=8419412a",
          thumb: "thumbs/1f-stairs.jpg?v=c0b614c0",
          room: "reception",
          start: { yaw: 0, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "2f-stairs", yaw: 3, pitch: 4, mount: "wall", icon: "stairs", label: "2nd Floor", targetYaw: 35 },
            { type: "link", to: "1f-bootcamp-door", yaw: -70, pitch: 0, mount: "wall", icon: "computer", label: "Bootcamp Area", targetYaw: 3 },
            { type: "link", to: "g-stairs", yaw: -42, pitch: -30, mount: "wall", icon: "stairs", label: "Ground Floor", targetYaw: -35 },
            { type: "link", to: "1f-reception", yaw: -115, pitch: -18, icon: "reception", label: "Reception", targetYaw: -5 }
          ]
        },
        {
          id: "1f-bootcamp-door",
          title: "Bootcamp Area Door",
          image: "photos/1f-bootcamp-door.jpg?v=a008bbe4",
          thumb: "thumbs/1f-bootcamp-door.jpg?v=c03da628",
          room: "reception",
          start: { yaw: 3, pitch: 2, hfov: 95 },
          hotspots: [
            { type: "link", to: "1f-bootcamp", yaw: 3, pitch: -2, mount: "wall", icon: "computer", label: "Bootcamp Area", targetYaw: -8 },
            { type: "link", to: "1f-reception", yaw: -80, pitch: -16, icon: "reception", label: "Reception", targetYaw: -5 },
            { type: "link", to: "1f-stairs", yaw: 172, pitch: -10, icon: "stairs", label: "Stairs", targetYaw: 0 }
          ]
        },
        {
          id: "1f-bootcamp",
          title: "Bootcamp Area",
          image: "photos/1f-bootcamp.jpg?v=6d9e0014",
          thumb: "thumbs/1f-bootcamp.jpg?v=7640a3a1",
          room: "bootcamp",
          start: { yaw: 10, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-bootcamp-door", yaw: 172, pitch: -4, mount: "wall", icon: "reception", label: "Reception", targetYaw: -177 },
            { type: "link", to: "1f-booths", yaw: -32, pitch: -12, icon: "sofa", label: "Window Booths", targetYaw: 30 },
            { type: "link", to: "1f-hex-tables", yaw: 28, pitch: -10, icon: "computer", label: "Hexagon Tables", targetYaw: 23 },
            { type: "link", to: "1f-tree-lounge", yaw: 50, pitch: -12, icon: "garden", label: "Tree Lounge", targetYaw: 60 },
            { type: "link", to: "1f-coffee", yaw: 100, pitch: -8, icon: "cup", label: "Coffee Bar", targetYaw: 12 }
          ]
        },
        {
          id: "1f-booths",
          title: "Window Booths",
          image: "photos/1f-booths.jpg?v=40b0935d",
          thumb: "thumbs/1f-booths.jpg?v=1c106bb1",
          room: "bootcamp",
          start: { yaw: 0, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-booth-seat", yaw: -15, pitch: -12, icon: "sofa", label: "Inside a Booth", targetYaw: -20 },
            { type: "link", to: "1f-teamwork", yaw: 62, pitch: -7, icon: "meeting", label: "Teamwork Corner", targetYaw: 5 },
            { type: "link", to: "1f-hex-tables", yaw: 120, pitch: -12, icon: "computer", label: "Hexagon Tables", targetYaw: 110 },
            { type: "link", to: "1f-bootcamp", yaw: -85, pitch: -6, icon: "forward", label: "Bootcamp Entrance", targetYaw: 148 }
          ]
        },
        {
          id: "1f-booth-seat",
          title: "Inside a Booth",
          image: "photos/1f-booth-seat.jpg?v=2513f5c8",
          thumb: "thumbs/1f-booth-seat.jpg?v=7a60cb97",
          room: "bootcamp",
          start: { yaw: -20, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-booths", yaw: 80, pitch: -14, icon: "forward", label: "Window Booths", targetYaw: 165 }
          ]
        },
        {
          id: "1f-hex-tables",
          title: "Hexagon Tables",
          image: "photos/1f-hex-tables.jpg?v=9a976256",
          thumb: "thumbs/1f-hex-tables.jpg?v=55ec0ea7",
          room: "bootcamp",
          start: { yaw: 100, pitch: -6, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-bootcamp", yaw: -157, pitch: -4, icon: "forward", label: "Bootcamp Entrance", targetYaw: -152 },
            { type: "link", to: "1f-booths", yaw: -50, pitch: -10, icon: "sofa", label: "Window Booths", targetYaw: -60 },
            { type: "link", to: "1f-teamwork", yaw: -25, pitch: -7, icon: "meeting", label: "Teamwork Corner", targetYaw: -20 },
            { type: "link", to: "1f-team-desks", yaw: 0, pitch: -12, icon: "computer", label: "Team Desks", targetYaw: -80 },
            { type: "link", to: "1f-tree-lounge", yaw: 90, pitch: -11, icon: "garden", label: "Tree Lounge", targetYaw: -42 }
          ]
        },
        {
          id: "1f-teamwork",
          title: "Teamwork Corner",
          image: "photos/1f-teamwork.jpg?v=92cf139e",
          thumb: "thumbs/1f-teamwork.jpg?v=b87ae5a2",
          room: "bootcamp",
          start: { yaw: 0, pitch: -2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-window-bar", yaw: -60, pitch: -8, icon: "forward", label: "Window Bar", targetYaw: 0 },
            { type: "link", to: "1f-team-desks", yaw: 62, pitch: -12, icon: "computer", label: "Team Desks", targetYaw: -2 },
            { type: "link", to: "1f-booths", yaw: -175, pitch: -14, icon: "sofa", label: "Window Booths", targetYaw: -118 },
            { type: "link", to: "1f-hex-tables", yaw: 130, pitch: -12, icon: "computer", label: "Hexagon Tables", targetYaw: 155 },
            { type: "info", yaw: 0, pitch: 12, title: "TEAMWORK", text: "The lettering on the end wall of the bootcamp area." }
          ]
        },
        {
          id: "1f-window-bar",
          title: "Window Bar",
          image: "photos/1f-window-bar.jpg?v=99ba36eb",
          thumb: "thumbs/1f-window-bar.jpg?v=3d28c347",
          room: "bootcamp",
          start: { yaw: 0, pitch: 2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-teamwork", yaw: 140, pitch: -20, icon: "meeting", label: "Teamwork Corner", targetYaw: 120 },
            { type: "link", to: "1f-booths", yaw: -112, pitch: -16, icon: "sofa", label: "Window Booths", targetYaw: 0 }
          ]
        },
        {
          id: "1f-team-desks",
          title: "Team Desks",
          image: "photos/1f-team-desks.jpg?v=a82b8bbb",
          thumb: "thumbs/1f-team-desks.jpg?v=1d84eeaa",
          room: "bootcamp",
          start: { yaw: -40, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-hex-tables", yaw: 82, pitch: -9, icon: "computer", label: "Hexagon Tables", targetYaw: -180 },
            { type: "link", to: "1f-tree-lounge", yaw: 45, pitch: -6, icon: "garden", label: "Tree Lounge", targetYaw: 50 },
            { type: "link", to: "1f-teamwork", yaw: 178, pitch: -14, icon: "meeting", label: "Teamwork Corner", targetYaw: -118 },
            { type: "info", yaw: -65, pitch: 4, title: "On the wall", text: "Some people dream of success, others make it happen." }
          ]
        },
        {
          id: "1f-tree-lounge",
          title: "Tree Lounge",
          image: "photos/1f-tree-lounge.jpg?v=c1866350",
          thumb: "thumbs/1f-tree-lounge.jpg?v=febe8030",
          room: "bootcamp",
          start: { yaw: 60, pitch: 0, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-conference", yaw: -50, pitch: -3, mount: "wall", icon: "meeting", label: "Conference Room", targetYaw: 15 },
            { type: "link", to: "1f-office-lounge", yaw: 12, pitch: -8, icon: "sofa", label: "Office Lounge", targetYaw: -25 },
            { type: "link", to: "1f-coffee", yaw: 100, pitch: -9, icon: "cup", label: "Coffee Bar", targetYaw: 130 },
            { type: "link", to: "1f-hex-tables", yaw: 138, pitch: -14, icon: "computer", label: "Hexagon Tables", targetYaw: -60 },
            { type: "link", to: "1f-team-desks", yaw: -130, pitch: -12, icon: "computer", label: "Team Desks", targetYaw: -135 }
          ]
        },
        {
          id: "1f-coffee",
          title: "Coffee Bar",
          image: "photos/1f-coffee.jpg?v=ac0c8953",
          thumb: "thumbs/1f-coffee.jpg?v=30008b9a",
          room: "bootcamp",
          start: { yaw: 120, pitch: 0, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-tree-lounge", yaw: -50, pitch: -14, icon: "garden", label: "Tree Lounge", targetYaw: -80 },
            { type: "link", to: "1f-manager", yaw: 8, pitch: -3, mount: "wall", icon: "office", label: "Manager Room", targetYaw: 0 },
            { type: "link", to: "1f-trainer", yaw: 38, pitch: -3, mount: "wall", icon: "office", label: "Trainer Room", targetYaw: 0 },
            { type: "link", to: "1f-quiet-sofas", yaw: 75, pitch: -12, icon: "sofa", label: "Quiet Sofas", targetYaw: -25 },
            { type: "link", to: "1f-bootcamp", yaw: -168, pitch: -12, icon: "forward", label: "Bootcamp Entrance", targetYaw: -80 }
          ]
        },
        {
          id: "1f-quiet-sofas",
          title: "Quiet Sofas",
          image: "photos/1f-quiet-sofas.jpg?v=ed8fbeac",
          thumb: "thumbs/1f-quiet-sofas.jpg?v=5230e8f4",
          room: "bootcamp",
          start: { yaw: 20, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-coffee", yaw: 155, pitch: -8, icon: "cup", label: "Coffee Bar", targetYaw: -60 },
            { type: "link", to: "1f-trainer", yaw: -85, pitch: 2, mount: "wall", icon: "office", label: "Trainer Room", targetYaw: 0 }
          ]
        },
        {
          id: "1f-office-lounge",
          title: "Office Lounge",
          image: "photos/1f-office-lounge.jpg?v=e2a636bb",
          thumb: "thumbs/1f-office-lounge.jpg?v=d5b0f4dc",
          room: "bootcamp",
          start: { yaw: 0, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-conference", yaw: -110, pitch: 0, mount: "wall", icon: "meeting", label: "Conference Room", targetYaw: 20 },
            { type: "link", to: "1f-washroom", yaw: -72, pitch: 0, mount: "wall", icon: "water", label: "Washroom", targetYaw: -80 },
            { type: "link", to: "1f-kitchen", yaw: -52, pitch: 0, mount: "wall", icon: "cup", label: "Kitchen", targetYaw: 20 },
            { type: "link", to: "1f-manager", yaw: 75, pitch: -2, mount: "wall", icon: "office", label: "Manager Room", targetYaw: 68 },
            { type: "link", to: "1f-tree-lounge", yaw: 155, pitch: -10, icon: "garden", label: "Tree Lounge", targetYaw: -168 }
          ]
        },
        {
          id: "1f-conference",
          title: "Conference Room",
          image: "photos/1f-conference.jpg?v=b62ba185",
          thumb: "thumbs/1f-conference.jpg?v=09947fe2",
          room: "conference",
          start: { yaw: 20, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-tree-lounge", yaw: -165, pitch: -2, mount: "wall", icon: "garden", label: "Tree Lounge", targetYaw: 130 }
          ]
        },
        {
          id: "1f-manager",
          title: "Manager Room",
          image: "photos/1f-manager.jpg?v=8cfce7cd",
          thumb: "thumbs/1f-manager.jpg?v=8c68d990",
          room: "manager",
          start: { yaw: 0, pitch: -2, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-office-lounge", yaw: -112, pitch: 2, mount: "wall", icon: "sofa", label: "Office Lounge", targetYaw: -105 },
            { type: "link", to: "1f-coffee", yaw: 165, pitch: -2, mount: "wall", icon: "cup", label: "Coffee Bar", targetYaw: -172 }
          ]
        },
        {
          id: "1f-trainer",
          title: "Trainer Room",
          image: "photos/1f-trainer.jpg?v=a66977c7",
          thumb: "thumbs/1f-trainer.jpg?v=316309e4",
          room: "trainer",
          start: { yaw: 0, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-coffee", yaw: -160, pitch: -2, mount: "wall", icon: "cup", label: "Coffee Bar", targetYaw: -142 },
            { type: "link", to: "1f-quiet-sofas", yaw: 155, pitch: -2, mount: "wall", icon: "sofa", label: "Quiet Sofas", targetYaw: 95 }
          ]
        },
        {
          id: "1f-washroom",
          title: "Washroom",
          image: "photos/1f-washroom.jpg?v=6ac9f78a",
          thumb: "thumbs/1f-washroom.jpg?v=194d2657",
          room: "washroom",
          start: { yaw: -80, pitch: -4, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-office-lounge", yaw: 108, pitch: -2, mount: "wall", icon: "exit", label: "Office Lounge", targetYaw: 108 }
          ]
        },
        {
          id: "1f-kitchen",
          title: "Kitchen",
          image: "photos/1f-kitchen.jpg?v=b27c7452",
          thumb: "thumbs/1f-kitchen.jpg?v=f6829e47",
          room: "kitchen",
          start: { yaw: 20, pitch: 0, hfov: 100 },
          hotspots: [
            { type: "link", to: "1f-office-lounge", yaw: -43, pitch: -2, mount: "wall", icon: "exit", label: "Office Lounge", targetYaw: 110 }
          ]
        }
      ]
    },
    {
      id: "second",
      lift: "2",
      name: "2nd Floor",
      subtitle: "Lab · Waiting & play area",
      picture: "2f-lab-back",
      firstScene: "2f-lobby",
      rooms: [
        { id: "lobby2", name: "2nd Floor Lobby", type: "Entrance", at: [4.5, 2.6], r: 1.3, enter: "2f-lobby", text: "Head of the stairs, in front of the glass door to the lab area." },
        { id: "waiting", name: "Waiting & Play Area", type: "Waiting", at: [-1.6, 2.4], r: 1.9, enter: "2f-waiting", text: "Seats along the front windows, a tree seat and a play corner beside the lab." },
        { id: "lab", name: "Lab", type: "Lab", at: [-1.8, -2.4], r: 2.4, enter: "2f-lab", text: "Large lab with rows of seats facing the stage and its screens." }
      ],
      scenes: [
        {
          id: "2f-stairs",
          title: "Stairs · 1st to 2nd Floor",
          image: "photos/2f-stairs.jpg?v=e59d12ab",
          thumb: "thumbs/2f-stairs.jpg?v=cef3f90a",
          landing: "below",
          start: { yaw: 35, pitch: 4, hfov: 95 },
          hotspots: [
            { type: "link", to: "2f-lobby", yaw: 20, pitch: 2, mount: "wall", icon: "stairs", label: "2nd Floor", targetYaw: 20 },
            { type: "link", to: "1f-stairs", yaw: -35, pitch: -20, mount: "wall", icon: "stairs", label: "1st Floor", targetYaw: -85 },
            { type: "info", yaw: 50, pitch: 36, title: "HUSTLE", text: "(verb) Let your actions be louder than your mouth." }
          ]
        },
        {
          id: "2f-lobby",
          title: "2nd Floor Lobby",
          image: "photos/2f-lobby.jpg?v=fd675957",
          thumb: "thumbs/2f-lobby.jpg?v=cefb672d",
          room: "lobby2",
          start: { yaw: 20, pitch: 0, hfov: 105 },
          hotspots: [
            { type: "link", to: "2f-lab-entrance", yaw: 6, pitch: -2, mount: "wall", icon: "door", label: "Lab Entrance", targetYaw: -2 },
            { type: "link", to: "2f-stairs", yaw: 90, pitch: -20, mount: "wall", icon: "stairs", label: "1st Floor", targetYaw: -35 }
          ]
        },
        {
          id: "2f-lab-entrance",
          title: "Lab Entrance",
          image: "photos/2f-lab-entrance.jpg?v=a46ad31b",
          thumb: "thumbs/2f-lab-entrance.jpg?v=ed71170d",
          room: "lobby2",
          start: { yaw: -2, pitch: 2, hfov: 95 },
          hotspots: [
            { type: "link", to: "2f-waiting", yaw: -2, pitch: -2, mount: "wall", icon: "sofa", label: "Waiting Area", targetYaw: 15 },
            { type: "link", to: "2f-stairs", yaw: 130, pitch: -20, mount: "wall", icon: "stairs", label: "1st Floor", targetYaw: -35 },
            { type: "link", to: "2f-lobby", yaw: -110, pitch: -12, icon: "forward", label: "2nd Floor Lobby", targetYaw: -174 }
          ]
        },
        {
          id: "2f-waiting",
          title: "Lab Waiting Area",
          image: "photos/2f-waiting.jpg?v=c0639784",
          thumb: "thumbs/2f-waiting.jpg?v=59712d6f",
          room: "waiting",
          start: { yaw: -10, pitch: 0, hfov: 100 },
          hotspots: [
            { type: "link", to: "2f-lab-entrance", yaw: -165, pitch: -2, mount: "wall", icon: "exit", label: "Lobby", targetYaw: 178 },
            { type: "link", to: "2f-play", yaw: 45, pitch: -10, icon: "kids", label: "Play Area", targetYaw: 60 },
            { type: "link", to: "2f-lab-doors", yaw: 84, pitch: -2, mount: "wall", icon: "computer", label: "Lab", targetYaw: -40 },
            { type: "link", to: "2f-tree", yaw: -12, pitch: -7, icon: "garden", label: "Tree Seat", targetYaw: -8 }
          ]
        },
        {
          id: "2f-play",
          title: "Play Area",
          image: "photos/2f-play.jpg?v=055dce5d",
          thumb: "thumbs/2f-play.jpg?v=b41583eb",
          room: "waiting",
          start: { yaw: 90, pitch: 4, hfov: 95 },
          hotspots: [
            { type: "link", to: "2f-lab-doors", yaw: 130, pitch: -6, icon: "computer", label: "Lab", targetYaw: -20 },
            { type: "link", to: "2f-lab-back", yaw: 52, pitch: -3, mount: "wall", icon: "computer", label: "Back of the Lab", targetYaw: 20 },
            { type: "link", to: "2f-tree", yaw: -22, pitch: -8, icon: "garden", label: "Tree Seat", targetYaw: -65 },
            { type: "link", to: "2f-waiting", yaw: -172, pitch: -7, icon: "sofa", label: "Waiting Area", targetYaw: -135 }
          ]
        },
        {
          id: "2f-tree",
          title: "Tree Seat",
          image: "photos/2f-tree.jpg?v=1aa7c4cb",
          thumb: "thumbs/2f-tree.jpg?v=18597f99",
          room: "waiting",
          start: { yaw: -5, pitch: -2, hfov: 95 },
          hotspots: [
            { type: "link", to: "2f-play", yaw: 115, pitch: -10, icon: "kids", label: "Play Area", targetYaw: 110 },
            { type: "link", to: "2f-lab-back", yaw: 100, pitch: -2, mount: "wall", icon: "computer", label: "Back of the Lab", targetYaw: 0 },
            { type: "link", to: "2f-waiting", yaw: 172, pitch: -6, icon: "sofa", label: "Waiting Area", targetYaw: 168 }
          ]
        },
        {
          id: "2f-lab-doors",
          title: "Lab · Front Door",
          image: "photos/2f-lab-doors.jpg?v=877a05e7",
          thumb: "thumbs/2f-lab-doors.jpg?v=f4bcf54f",
          room: "lab",
          start: { yaw: -40, pitch: 2, hfov: 105 },
          hotspots: [
            { type: "link", to: "2f-lab-back", yaw: -5, pitch: -2, icon: "computer", label: "Back of the Lab", targetYaw: -10 },
            { type: "link", to: "2f-play", yaw: -100, pitch: -12, icon: "kids", label: "Play Area", targetYaw: -50 },
            { type: "link", to: "2f-lab-entrance", yaw: 158, pitch: 0, mount: "wall", icon: "exit", label: "Lobby", targetYaw: -2 }
          ]
        },
        {
          id: "2f-lab-back",
          title: "Lab · Back Rows",
          image: "photos/2f-lab-back.jpg?v=d89752f0",
          thumb: "thumbs/2f-lab-back.jpg?v=06e0715b",
          room: "lab",
          start: { yaw: 0, pitch: -2, hfov: 100 },
          hotspots: [
            { type: "link", to: "2f-lab", yaw: 0, pitch: -14, icon: "computer", label: "Middle of the Lab", targetYaw: 10 },
            { type: "link", to: "2f-lab-doors", yaw: 130, pitch: 0, mount: "wall", label: "Lab Door", targetYaw: 175 },
            { type: "link", to: "2f-play", yaw: -106, pitch: 0, mount: "wall", icon: "kids", label: "Play Area", targetYaw: -128 },
            { type: "info", yaw: -160, pitch: 4, title: "Wall of quotes", text: "Portraits and quotes about technology and success. One of them, by Bill Gates: Success today requires the agility and drive to constantly rethink, reinvigorate, react, and reinvent." }
          ]
        },
        {
          id: "2f-lab",
          title: "Lab",
          image: "photos/2f-lab.jpg?v=bef0909b",
          thumb: "thumbs/2f-lab.jpg?v=57d5845c",
          room: "lab",
          start: { yaw: 0, pitch: -2, hfov: 100 },
          hotspots: [
            { type: "link", to: "2f-lab-stage", yaw: 0, pitch: -10, icon: "screen", label: "Front of the Lab", targetYaw: -180 },
            { type: "link", to: "2f-lab-back", yaw: -170, pitch: -14, icon: "computer", label: "Back of the Lab", targetYaw: -180 }
          ]
        },
        {
          id: "2f-lab-stage",
          title: "Lab · Front",
          image: "photos/2f-lab-stage.jpg?v=41bb1c5a",
          thumb: "thumbs/2f-lab-stage.jpg?v=fe19bad2",
          room: "lab",
          start: { yaw: 0, pitch: -2, hfov: 110 },
          hotspots: [
            { type: "link", to: "2f-lab", yaw: 0, pitch: -14, icon: "computer", label: "Middle of the Lab", targetYaw: -180 }
          ]
        }
      ]
    }
  ]
};

window.TOUR_HD = {"cols":8,"rows":4,"w":1488,"h":992,"url":"hd/","v":"?v=f321d52f","places":["1f-bootcamp","1f-bootcamp-door","1f-booth-seat","1f-booths","1f-coffee","1f-conference","1f-hex-tables","1f-kitchen","1f-manager","1f-office-lounge","1f-quiet-sofas","1f-reception","1f-stairs","1f-team-desks","1f-teamwork","1f-trainer","1f-tree-lounge","1f-washroom","1f-window-bar","2f-lab","2f-lab-back","2f-lab-doors","2f-lab-entrance","2f-lab-stage","2f-lobby","2f-play","2f-stairs","2f-tree","2f-waiting","g-entrance","g-lobby","g-masjid-doors","g-masjid-foyer","g-mihrab","g-prayer-centre","g-prayer-entrance","g-prayer-hall","g-stairs","g-stairs-foot","g-transactions","g-wudu","o-front","o-it-park","o-masjid","o-road","o-street","o-transactions"]};
if (window.TOUR_LITE) {
  Object.assign(window.TOUR_HD, { cols: 4, rows: 2, url: 'phone/hd/', ext: '.webp' });
  TOUR_DATA.parks.forEach(function (p) { p.scenes.forEach(function (s) { s.image = 'phone/' + s.image; if (s.thumb) s.thumb = 'phone/' + s.thumb; }); });
}
