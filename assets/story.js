"use strict";

// 胶卷是手动挑选的一组照片，与蛋糕和旅行照片的随机/分类展示分开。
// 来自备忘录「9张图」，按日期排列；网页图片位于 images/精彩照片。
// 我预设的一张和访客选的一张进入两个照片套。
window.GIFT_STORY = {
  // 同款实物蛋糕贴纸；亮起与熄灭两张图使用完全一致的画布和位置。
  ritual: {
    cakeSticker: "ritual-assets/cake-off.webp",
    cakeStickerLit: "ritual-assets/cake-lit.webp",
    childhoodNote: "小小v&小小甜",
    returnNote: "但我们真正的故事，是从这一天开始的。"
  },
  // 最后一张四宫格相纸与生日收尾的文案。
  photobooth: {
    title: "Happy 22nd Birthday",
    slogan: "One more memory.",
    name: "VV",
    note: "22岁，和你走向更多明天。"
  },
  originNote: "五一节，第一张合照呀。虽然老是说还不如不过那个五一节，就没后面那些事，但还是谢谢五一节吧。。。",
  letter: { text: "恭喜获得真实小猪信一封", recipient: "代殊唯亲启" },
  // 每两张照片外沿的地点标签。
  storyCards: [
    { id: "story-01", after: "film-02", title: "杭州", text: "" },
    { id: "story-02", after: "film-04", title: "温州", text: "" },
    { id: "story-03", after: "film-06", title: "平潭", text: "" },
    { id: "story-04", after: "film-08", title: "上海", text: "" }
  ],
  // 我提前选好的是 5/6 生日迪士尼，也是按时间排列的第一张。
  preferredMemoryId: "film-01",
  film: [
    { id: "film-01", src: "./images/精彩照片/01-0506-disney.webp", note: "", description: "5.6我生日，我们去迪士尼了呀，我那天特别特别开心，然后后面就决定和你认真相处了" },
    { id: "film-02", src: "./images/精彩照片/02-0523-hangzhou.webp", note: "5/23 · 杭州，第二次见面", description: "5/23第二次见面在杭州呀，盘点那些有西湖情结的男人。。对那次唯一记忆是puff好玩的" },
    { id: "film-03", src: "./images/精彩照片/03-0608-jinhua.webp", note: "6/8 · 金华，在一起", description: "6/8金华呀，两个人在一起了" },
    { id: "film-04", src: "./images/精彩照片/04-0816-wenzhou.webp", note: "8/16 · 温州，美美", description: "8/16在温州，我选这组是因为我很美美呀" },
    { id: "film-05", src: "./images/精彩照片/05-0926-pintan.webp", note: "9/26 · 平潭，中秋烟花", description: "9/26中秋节去平潭了，我真的特别特别开心，我们放了烟花还吃了海鲜呀，有个人非要把我丢进海里，整到两个人全身都是沙，真的瓜" },
    { id: "film-06", src: "./images/精彩照片/06-0926-pintan-boat.webp", note: "9/26 · 平潭，海上烟花", description: "9/26平潭核心金色记忆球，允许我放两张吧，这个船真的荡得好吓人，但在途中我们还看了烟花呀" },
    { id: "film-07", src: "./images/精彩照片/07-1002-noodles.webp", note: "10/2 · 国庆，螺蛳粉", description: "10/2国庆节两个人依旧难舍难分，终于有人陪我去吃螺蛳粉了，肥姨妈真好吃" },
    { id: "film-08", src: "./images/精彩照片/08-1108-coin-cake.webp", note: "11/8 · 临走前的金币饼", description: "临走前的金币饼，前一天在4in耍断片了，第二天吃完这个还吐了，这张两个人好像高中生" },
    { id: "film-09", src: "./images/精彩照片/09-1115-nezha-balloon.webp", note: "11/15 · 哪吒气球", description: "11/15盘点那些拍出爆款的情侣时刻，我的哪吒气球…." }
  ],
  reverseNote: "其实，只要照片里有你，\n哪一天都是我想留住的日子。\n以后的回忆，也想和你一起慢慢攒。",
  places: [
    { id: "Shanghai", name: "上海", script: "Shanghai", tone: "blue", note: "把一起走过的街，和那些普通又特别的日子，收在这里。" },
    { id: "Wenzhou", name: "温州", script: "Wenzhou", tone: "rose", note: "走过的路、吃过的饭，还有身边的你，都是想留住的回忆。" },
    { id: "Pintan", name: "平潭", script: "Pintan", tone: "sage", note: "风吹过，海也记得。下一次，还想和你一起去看。" }
  ]
};
