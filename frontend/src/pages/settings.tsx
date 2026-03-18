import dynamic from "next/dynamic";

const QuestLayerPage = dynamic(
  () => import("../components/QuestLayerPage").then((module) => module.QuestLayerPage),
  { ssr: false }
);

export default function SettingsPage() {
  return <QuestLayerPage defaultPanel="settings" />;
}
