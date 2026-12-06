const { precomputeMessages, lowerTaggedTemplates } = require("@generaltranslation/compiler/babel");

module.exports = function (api) {
  api.cache(true);
  return {
    // GT's plugins run before the preset's compiler: one hashes messages at build time, one lowers
    // tagged templates for React Compiler. Branding comes last, so hashes use upstream's text.
    plugins: [
      precomputeMessages,
      lowerTaggedTemplates,
      require.resolve("./plugins/catgirlBrandingBabelPlugin.cjs"),
    ],
    presets: [["babel-preset-expo", { unstable_transformImportMeta: true }]],
  };
};
