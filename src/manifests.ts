// Generated from the Hugging Face repository metadata, pinned to immutable commits.
export interface Asset { path:string; bytes:number; hash:string; algorithm:"sha256"|"git-sha1" }
export interface Manifest { revision:string; assets:readonly Asset[] }
export const manifests: Readonly<Record<string,Manifest>> = {
  "Xenova/paraphrase-multilingual-MiniLM-L12-v2": {
  "revision": "2c4055b12046f11709e9df2c122e59ffbdc2f900",
  "assets": [
    {
      "path": "config.json",
      "bytes": 673,
      "hash": "ce7fe159b2eee53ef2b9704a72a4efa6c22248b4",
      "algorithm": "git-sha1"
    },
    {
      "path": "onnx/model_quantized.onnx",
      "bytes": 118308126,
      "hash": "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc",
      "algorithm": "sha256"
    },
    {
      "path": "special_tokens_map.json",
      "bytes": 280,
      "hash": "d5698132694f4f1bcff08fa7d937b1701812598e",
      "algorithm": "git-sha1"
    },
    {
      "path": "tokenizer.json",
      "bytes": 17082913,
      "hash": "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441",
      "algorithm": "sha256"
    },
    {
      "path": "tokenizer_config.json",
      "bytes": 496,
      "hash": "9f3bfd538ec86d360dc988dac25e3cfb0c4c14d5",
      "algorithm": "git-sha1"
    },
    {
      "path": "unigram.json",
      "bytes": 14763234,
      "hash": "71b44701d7efd054205115acfa6ef126c5d2f84bd3affe0c59e48163674d19a6",
      "algorithm": "sha256"
    }
  ]
},
  "onnx-community/roberta-base-squad2-ONNX": {
  "revision": "6d1aeed784b6386659454d3be72de76fad8b73db",
  "assets": [
    {
      "path": "config.json",
      "bytes": 817,
      "hash": "69e4bc1f3e7f8a0b886af379c5add2443e736c5a",
      "algorithm": "git-sha1"
    },
    {
      "path": "merges.txt",
      "bytes": 456318,
      "hash": "226b0752cac7789c48f0cb3ec53eda48b7be36cc",
      "algorithm": "git-sha1"
    },
    {
      "path": "onnx/model_quantized.onnx",
      "bytes": 125257626,
      "hash": "b573474247f705a1d0bd21997e690d8b7f8bc4379066fc11498bcdd08f735b6b",
      "algorithm": "sha256"
    },
    {
      "path": "special_tokens_map.json",
      "bytes": 957,
      "hash": "06a55849fa69a91e7179d909e373179ff7467d8c",
      "algorithm": "git-sha1"
    },
    {
      "path": "tokenizer.json",
      "bytes": 3558642,
      "hash": "d8059234da10f3ae6513891308e25f256dc1db6d",
      "algorithm": "git-sha1"
    },
    {
      "path": "tokenizer_config.json",
      "bytes": 1302,
      "hash": "faa3b12741f14bc68132f0d8bacb6de775ea064e",
      "algorithm": "git-sha1"
    },
    {
      "path": "vocab.json",
      "bytes": 798293,
      "hash": "4ebe4bb3f3114daf2e4cc349f24873a1175a35d7",
      "algorithm": "git-sha1"
    }
  ]
},
  "onnx-community/Florence-2-base-ft": {
    "revision": "e88a44eaf3791a35eae0c5a47b3dbcd36e67eb6f",
    "assets": [
      {
        "path": "added_tokens.json",
        "bytes": 22410,
        "hash": "bb62c40f2753d671d3433f3fb6cee6634a76cbfc",
        "algorithm": "git-sha1"
      },
      {
        "path": "config.json",
        "bytes": 5432,
        "hash": "f73f68ab97b370d4e70759c1be2967d891726ad8",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 292,
        "hash": "44ad5ddf0872b609295be720feab64296f6bb238",
        "algorithm": "git-sha1"
      },
      {
        "path": "merges.txt",
        "bytes": 456318,
        "hash": "226b0752cac7789c48f0cb3ec53eda48b7be36cc",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_q4.onnx",
        "bytes": 64393474,
        "hash": "be7a2f33e65f8d65538024772fda4d1c5a7752d60a7159aadf53f9f4798b90fa",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/embed_tokens_q4.onnx",
        "bytes": 157560063,
        "hash": "f972f338dedea6b67e10e87aacc0dfd4e247f1e18c60d3911af9e6b9edb68f32",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_q4.onnx",
        "bytes": 30058778,
        "hash": "34b17bcf191dacb79bd482b94bad5cf1ba39bc770f6a4c9ae26f28b89c235e4b",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/vision_encoder_q4.onnx",
        "bytes": 81236858,
        "hash": "8f211dfc176996d14e24d551f8e02530de781dd8b30d9e7d35b69b7c2d0340ce",
        "algorithm": "sha256"
      },
      {
        "path": "preprocessor_config.json",
        "bytes": 2673,
        "hash": "f0262fff97911d278f7ae3b3447f04c74a3c032c",
        "algorithm": "git-sha1"
      },
      {
        "path": "special_tokens_map.json",
        "bytes": 146627,
        "hash": "d748fe272a81974cb735e2d1d6821bb294566849",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer.json",
        "bytes": 2297961,
        "hash": "c6919f318f277e660b557212ed1edaf28b037fc8",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 197658,
        "hash": "c6d6ca1e273fdccf972eeca8f0b75672f8ee575f",
        "algorithm": "git-sha1"
      },
      {
        "path": "vocab.json",
        "bytes": 1099884,
        "hash": "94a2f4fd50e976bda926c700291522ea1a79323f",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/speecht5_hifigan": {
    "revision": "cf980c3610d7b7f20919960031066ef7905737bd",
    "assets": [
      {
        "path": "config.json",
        "bytes": 636,
        "hash": "0a7082eeb84ebcfd0ae7cfd9e3ce5939dcbe39c4",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/model.onnx",
        "bytes": 55432026,
        "hash": "26408d9b8b3e83e66a3ef614a5621b84cacdcabd81b3a6a2fa984eb788566e6c",
        "algorithm": "sha256"
      }
    ]
  },
  "Xenova/whisper-tiny": {
    "revision": "5332fcc35e32a33b86612b9a57a89be7906102b1",
    "assets": [
      {
        "path": "config.json",
        "bytes": 2248,
        "hash": "dea913aa8ec7d53db029e97c97a766d534c8da04",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 3716,
        "hash": "72e54ad7340e05287aa731f9d8556b5368be3fe0",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "bytes": 30727765,
        "hash": "6c0c125986b007d2e3734bec84c18bda0152071b90b87fadac6d7764499927a0",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "bytes": 10124910,
        "hash": "fd9d995b9dcb0520f0dbf6cf68651af639fc385f594d9d876e69ca2802dc438e",
        "algorithm": "sha256"
      },
      {
        "path": "preprocessor_config.json",
        "bytes": 339,
        "hash": "91876762a536a746d268353c5cba57286e76b058",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer.json",
        "bytes": 2480466,
        "hash": "1e95340ff836fad1b5932e800fb7b8c5e6d78a74",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 282683,
        "hash": "d13b786c04765fb1a06492b53587752cd67665ea",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/speecht5_tts": {
    "revision": "1723781b8ce2d02f0400c8337be04ae8ee3d6d56",
    "assets": [
      {
        "path": "config.json",
        "bytes": 2129,
        "hash": "b1907daac0655d66e5eaabcca18eae7f03d95e22",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 185,
        "hash": "5134d20cc23187d2c754f18b853152738942bf25",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged.onnx",
        "bytes": 244486683,
        "hash": "c055656c559c5d17055a87d5c7ec544326b8852d372f171ce27c52945d836465",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model.onnx",
        "bytes": 342803468,
        "hash": "a676c62303a4d29ea3ba026a698de4877ee0b0be60350c9f283eb4c5369fad08",
        "algorithm": "sha256"
      },
      {
        "path": "preprocessor_config.json",
        "bytes": 458,
        "hash": "98a41e66e16f3225a15cb2b51c963fe2213aa273",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer.json",
        "bytes": 5269,
        "hash": "82040a3de0c623cf1abed5dc168f1752c213fabf",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 324,
        "hash": "4e67185d94737366bbb150c843c5c47f365080c3",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/distilbart-cnn-6-6": {
    "revision": "6b476295a3cf27d5b20e8c8b847a54ab8e5d0df9",
    "assets": [
      {
        "path": "config.json",
        "bytes": 1852,
        "hash": "68236fb52ff2874cd01d06f2711eb02b5368dd46",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 363,
        "hash": "4a73cf2cea5119537435d476b9a8111bb35aff7e",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "bytes": 155102167,
        "hash": "7a584dce621f77e39008055b6ef4ae9d3698241758e568edf3e5b0ad5fd6ccb2",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "bytes": 128819737,
        "hash": "14d9b2d8fb1b6ebf7133046eaba3ea0dc0539be0523caa14c3e9b22131518a02",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 2108614,
        "hash": "0a8c0b45732f8d10dabe30503fd189466523ae68",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 1335,
        "hash": "400dc19956ae7c46e593f65dbf320fb494a963f3",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/m2m100_418M": {
    "revision": "9c374f0b7aca709787cea97b047bfbbd1559d177",
    "assets": [
      {
        "path": "config.json",
        "bytes": 908,
        "hash": "4f466cf3049e59ef8bb5de9b67f4275fa8f7257a",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 233,
        "hash": "434f8e78dc0d584e14d179bd47be7e329df86cb0",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "bytes": 344128178,
        "hash": "007654bcabb6cea6fd3bde34ce933137b431330b3755781145d7b6906270b45a",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "bytes": 287856370,
        "hash": "13a94e354a9140764eb81102d77d3ec6952d796e6f113c651eeb3c3443da0386",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 7988527,
        "hash": "cd68f923c35fc0da05d4bb83125bdcbe6ff9211b",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 1813,
        "hash": "b177ccaad20b2538951a05fcaf7093bd2b0a92b1",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/vit-gpt2-image-captioning": {
    "revision": "077550ae0729f9af280c9d885ea9b0380fc8e815",
    "assets": [
      {
        "path": "config.json",
        "bytes": 4888,
        "hash": "7dd4da733bed9b207d4d298fbdc1f2522b213b34",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 184,
        "hash": "af80627988c9f9542ffcde39bd51942c0d3bd99c",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "bytes": 158599996,
        "hash": "1f3ec53b5fc3614c0b54ee786755a7ec3007841f57543f8e241499edfadfa98f",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "bytes": 87453213,
        "hash": "6f6e2e27c11303cf533682184543333e7ecb930a734197a0272a1e408aba2766",
        "algorithm": "sha256"
      },
      {
        "path": "preprocessor_config.json",
        "bytes": 378,
        "hash": "fdac17c98fd3b94bbdb6dead851966e46282d9d9",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer.json",
        "bytes": 2107928,
        "hash": "6cf4037be3495495a325625d71d98c3271de9ab8",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 456,
        "hash": "6f7721876b78a25a3d68b489e052d838e2ce210b",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/all-MiniLM-L6-v2": {
    "revision": "751bff37182d3f1213fa05d7196b954e230abad9",
    "assets": [
      {
        "path": "config.json",
        "bytes": 650,
        "hash": "72147e4ff4426ebedbfa2146c4a0999def51a313",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/model_quantized.onnx",
        "bytes": 22972370,
        "hash": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 711661,
        "hash": "c17ed520ed8438736732a54957a69306b8822215",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 366,
        "hash": "37fca74771bc76a8e01178ce3a6055a0995f8093",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/opus-mt-en-fr": {
    "revision": "28726206f80896b90035bd99cccd5cc1e151f916",
    "assets": [
      {
        "path": "config.json",
        "bytes": 1411,
        "hash": "0384b144d7dd05ba622f17ffb3e77a76f0dba743",
        "algorithm": "git-sha1"
      },
      {
        "path": "generation_config.json",
        "bytes": 293,
        "hash": "22387016535f6300a9f8c5b68055b5c0ffe5cc34",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "bytes": 57381512,
        "hash": "333b244bce16023df04541c8cf9fd60aec9b0569da393c4b831d561897b0bda8",
        "algorithm": "sha256"
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "bytes": 50090398,
        "hash": "0a81bdba62f53223740a8c6c6f58e716eba8ea1f92dfa569caf27ed5e3b6a0f7",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 5637839,
        "hash": "75a7ff0cd7f07b02bf1bada7aaebb78a3df6ab0c",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 280,
        "hash": "7c94f42eb8d3de71403c25a7a8564f6995308faa",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/nli-deberta-v3-xsmall": {
    "revision": "2a4f614a701367a02d51389039afc998faeda637",
    "assets": [
      {
        "path": "config.json",
        "bytes": 1038,
        "hash": "9c906659502692f9b18a53be54b020bb91148c6a",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/model_quantized.onnx",
        "bytes": 87246587,
        "hash": "3fac2500c45c75af42c7711de0d1b93d59577456100208be0dc1f9e8811946b6",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 8656551,
        "hash": "9bbea7ec181466567dc3d7dfd8bc69fd537c3f7c",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 384,
        "hash": "efd11ae7133f17bc83a490f6e4d4ef468072abb6",
        "algorithm": "git-sha1"
      }
    ]
  },
  "Xenova/nli-deberta-v3-small": {
    "revision": "6bc2a55c7c0f7e2bc68de60bb248e523e2612abb",
    "assets": [
      {
        "path": "config.json",
        "bytes": 1037,
        "hash": "460baf37cd77537753dfd9615ad676027bd9c92c",
        "algorithm": "git-sha1"
      },
      {
        "path": "onnx/model_quantized.onnx",
        "bytes": 172440643,
        "hash": "4edae6adf6ef735d3983a052113e8a235da2e9ac6a6cadf33f3fc088117e6051",
        "algorithm": "sha256"
      },
      {
        "path": "tokenizer.json",
        "bytes": 8656551,
        "hash": "9bbea7ec181466567dc3d7dfd8bc69fd537c3f7c",
        "algorithm": "git-sha1"
      },
      {
        "path": "tokenizer_config.json",
        "bytes": 384,
        "hash": "efd11ae7133f17bc83a490f6e4d4ef468072abb6",
        "algorithm": "git-sha1"
      }
    ]
  }
}
