/*
  words.js: palavras curtas para ler, por nível da jornada. Roda no
  navegador (window.Words) e no Node (require).

  Cada palavra é [id, hangul, romanização esperada]:
  - o id é estável e é a chave do significado em site/i18n/*.json
    (coreano.words.<id>), um por idioma;
  - a romanização NÃO é usada pelo jogo (ele calcula com o hangul.js):
    está aqui para o tools/coreano/check.js conferir que as regras de
    pronúncia acertam cada palavra. Palavra nova só entra com o check
    passando.
*/
(() => {
  // prettier-ignore
  const WORDS = {
    // Sem final: cada bloco se lê sozinho.
    "words-1": [
      ["milk", "우유", "uyu"], ["child", "아이", "ai"], ["cucumber", "오이", "oi"],
      ["tree", "나무", "namu"], ["sea", "바다", "bada"], ["hat", "모자", "moja"],
      ["meat", "고기", "gogi"], ["mother", "어머니", "eomeoni"], ["father", "아버지", "abeoji"],
      ["butterfly", "나비", "nabi"], ["singer", "가수", "gasu"], ["rain", "비", "bi"],
      ["pants", "바지", "baji"], ["chair", "의자", "uija"], ["lion", "사자", "saja"],
      ["map", "지도", "jido"], ["head", "머리", "meori"], ["coffee", "커피", "keopi"],
      ["pizza", "피자", "pija"], ["radio", "라디오", "radio"],
    ],
    // Com final, mas sem nada mudando entre os blocos.
    "words-2": [
      ["kimchi", "김치", "gimchi"], ["hangul", "한글", "hangeul"], ["seoul", "서울", "seoul"],
      ["person", "사람", "saram"], ["water", "물", "mul"], ["rice", "밥", "bap"],
      ["house", "집", "jip"], ["mountain", "산", "san"], ["river", "강", "gang"],
      ["book", "책", "chaek"], ["friend", "친구", "chingu"], ["school", "학교", "hakgyo"],
      ["bag", "가방", "gabang"], ["love", "사랑", "sarang"], ["airport", "공항", "gonghang"],
      ["teacher", "선생님", "seonsaengnim"], ["cat", "고양이", "goyangi"],
      ["puppy", "강아지", "gangaji"], ["time", "시간", "sigan"], ["name", "이름", "ireum"],
    ],
    // Regras de som: a escrita e a fala diferem (veja link() no hangul.js).
    "words-3": [
      ["korean", "한국어", "hangugeo"], ["music", "음악", "eumak"], ["word", "단어", "daneo"],
      ["sunday", "일요일", "iryoil"], ["friday", "금요일", "geumyoil"], ["clothes", "옷", "ot"],
      ["flower", "꽃", "kkot"], ["kitchen", "부엌", "bueok"], ["chicken", "닭", "dak"],
      ["together", "같이", "gachi"], ["much", "많이", "mani"], ["broth", "국물", "gungmul"],
      ["newYear", "설날", "seollal"], ["independence", "독립", "dongnip"],
      ["drink", "음료", "eumnyo"], ["have", "있어요", "isseoyo"],
      ["notHave", "없어요", "eopseoyo"], ["reads", "읽어요", "ilgeoyo"],
      ["sits", "앉아요", "anjayo"],
    ],
    // Expressões do dia a dia.
    "words-4": [
      ["hello", "안녕하세요", "annyeonghaseyo"], ["bye", "안녕히 가세요", "annyeonghi gaseyo"],
      ["thanks", "감사합니다", "gamsahamnida"], ["thanksCasual", "고맙습니다", "gomapseumnida"],
      ["sorry", "미안합니다", "mianhamnida"], ["yes", "네", "ne"], ["no", "아니요", "aniyo"],
      ["okay", "괜찮아요", "gwaenchanayo"], ["please", "주세요", "juseyo"],
      ["howMuch", "얼마예요", "eolmayeyo"], ["iLoveYou", "사랑해요", "saranghaeyo"],
      ["goodNight", "잘 자요", "jal jayo"], ["niceToMeet", "반갑습니다", "bangapseumnida"],
      ["toilet", "화장실", "hwajangsil"], ["good", "좋아요", "joayo"],
      ["delicious", "맛있어요", "masisseoyo"], ["waterPlease", "물 주세요", "mul juseyo"],
    ],
  };

  const Words = { WORDS };
  if (typeof module === "object" && module.exports) module.exports = Words;
  else window.Words = Words;
})();
