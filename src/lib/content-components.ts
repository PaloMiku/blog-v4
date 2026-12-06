import BlogHeader from '../components/blog/BlogHeader.astro'
/**
 * MDX 内容组件映射表。
 *
 * 转换后的 .mdx 使用未 import 的组件名（如 `<Alert />`），由
 * `<Content components={...} />` 渲染时注入，这样各 MDX 无需各自写 import。
 *
 * ⚠️ 未注册的组件名会让构建直接报错（而非静默渲染成空白），这是想要的失败方式。
 */
import Alert from '../components/content/Alert.astro'
import Badge from '../components/content/Badge.astro'
import Blur from '../components/content/Blur.astro'
import CardList from '../components/content/CardList.astro'
import Chat from '../components/content/Chat.astro'
import Copy from '../components/content/Copy.astro'
import Folding from '../components/content/Folding.astro'
import InfoCard from '../components/content/InfoCard.astro'
import Key from '../components/content/Key.astro'
import LinkBanner from '../components/content/LinkBanner.astro'
import LinkCard from '../components/content/LinkCard.astro'
import Music from '../components/content/Music.astro'
import Pic from '../components/content/Pic.astro'
import ProjectGroup from '../components/content/ProjectGroup.astro'
import Quote from '../components/content/Quote.astro'
import Tab from '../components/content/Tab.astro'
import Tip from '../components/content/Tip.astro'
import VideoEmbed from '../components/content/VideoEmbed.astro'

/** 按 MD 中的指令出现次数降序，便于判断移植优先级 */
export const contentComponents = {
	Alert,
	Folding,
	Tab,
	Pic,
	LinkCard,
	LinkBanner,
	Key,
	Copy,
	VideoEmbed,
	CardList,
	Quote,
	Music,
	ProjectGroup,
	Badge,
	Blur,
	InfoCard,
	Chat,
	Tip,
	BlogHeader,
}
