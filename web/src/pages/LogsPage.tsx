import {App, Select, Space} from "antd";
import {useEffect, useMemo, useRef, useState} from "react";
import AsyncButton from "../components/AsyncButton.tsx";
import {useWS} from "../hooks/useWS.ts";
import {useApi} from "../hooks/useApi.ts";
import ansiHTML from "../utils/ansi.ts";
import {COLORS} from "../theme/colors.ts";
import {useIsMobile} from "../hooks/useIsMobile";

type ContainerList = {
    value: string;
    label: string;
    status: "started" | "stopped";
    labels: Record<string, string>;
};

export const LogsPage = () => {
    const guiApi = useApi();
    const {notification} = App.useApp();
    const isMobile = useIsMobile();

    const [containers, setContainers] = useState<ContainerList[]>([]);
    const [containerId, setContainerId] = useState<string | undefined>(undefined);
    const [data, setData] = useState<string[]>([]);

    const logRef = useRef<HTMLDivElement | null>(null);

    const stream = useWS<string>(
        () => {
            notification.error({
                message: "Logs stream closed",
            });
        },
        () => {
            console.log({
                message: "Logs stream connected",
            });
        },
        (e, first) => {
            setData((prev) => {
                if (first) return [e];
                return [...prev, e];
            });
        }
    );

    async function listContainers() {
        try {
            const containers = await guiApi.containers.containersList();
            if (containers.error) {
                throw new Error(containers.error.error);
            }

            const options =
                containers.data.containers?.flatMap<ContainerList>((container) => {
                    if (!container.names || !container.id) {
                        return [];
                    }

                    return [
                        {
                            label: container.labels?.app
                                ? `${container.labels.app} ( ${container.names[0].replace("/", "")} )`
                                : container.names[0].replace("/", ""),
                            value: container.id,
                            status: container.state === "running" ? "started" : "stopped",
                            labels: container.labels ?? {},
                        },
                    ];
                }) ?? [];

            setContainers(options);

            if (options.length && !containerId) {
                setContainerId(options[0].value);
            }
        } catch (e: any) {
            notification.error({
                message: "Failed to list containers",
                description: e.message,
            });
        }
    }

    useEffect(() => {
        void listContainers();
    }, []);

    useEffect(() => {
        if (!containerId) return;

        setData([]);
        stream.start(`/api/containers/${containerId}/logs`);

        return () => {
            stream.stop();
        };
    }, [containerId]);

    useEffect(() => {
        const el = logRef.current;
        if (!el) return;

        el.scrollTop = el.scrollHeight;
    }, [data]);

    const commandContainer = (command: "start" | "stop" | "restart") => async () => {
        const messages = {
            start: "Container started",
            stop: "Container stopped",
            restart: "Container restarted",
        };

        try {
            if (!containerId) return;

            const res = await guiApi.containers.containersCreate(containerId, command);
            if (res.error) {
                throw new Error(res.error.error);
            }

            if (command === "start" || command === "restart") {
                setData([]);
                stream.start(`/api/containers/${containerId}/logs`);
            } else {
                stream.stop();
            }

            await listContainers();

            notification.success({
                message: messages[command],
            });
        } catch (e: any) {
            notification.error({
                message: `Failed to ${command} container`,
                description: e.message,
            });
        }
    };

    const selectedContainer = useMemo(
        () => containers.find((container) => container.value === containerId),
        [containers, containerId]
    );

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                height: "100%",
            }}
        >
            <div
                style={{
                    display: "flex",
                    flexDirection: isMobile ? "column" : "row",
                    gap: 8,
                    alignItems: isMobile ? "stretch" : "center",
                    background: COLORS.bgCard,
                    borderRadius: 12,
                    padding: 12,
                    flexShrink: 0,
                }}
            >
                <Select<string>
                    options={containers}
                    value={containerId}
                    style={{flex: 1, minWidth: isMobile ? undefined : 200}}
                    onSelect={(value) => setContainerId(value)}
                    placeholder="Select container"
                />

                <Space size={8} style={{flexShrink: 0}}>
                    {selectedContainer?.status === "started" && (
                        <>
                            <AsyncButton
                                onAsyncClick={commandContainer("restart")}
                                size={isMobile ? "middle" : "small"}
                            >
                                Restart
                            </AsyncButton>

                            <AsyncButton
                                disabled={selectedContainer.labels.app === "gui"}
                                onAsyncClick={commandContainer("stop")}
                                size={isMobile ? "middle" : "small"}
                            >
                                Stop
                            </AsyncButton>
                        </>
                    )}

                    {selectedContainer?.status === "stopped" && (
                        <AsyncButton
                            onAsyncClick={commandContainer("start")}
                            size={isMobile ? "middle" : "small"}
                        >
                            Start
                        </AsyncButton>
                    )}
                </Space>
            </div>

            <div
                ref={logRef}
                style={{
                    flex: 1,
                    minHeight: 0,
                    overflow: "auto",
                    borderRadius: 12,
                    background: "#111827",
                    border: "1px solid rgba(255,255,255,0.08)",
                    padding: 12,
                    fontFamily:
                        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                    fontSize: 12,
                    lineHeight: 1.5,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    color: "#e5e7eb",
                }}
            >
                {data.length === 0 ? (
                    <div style={{opacity: 0.6}}>No logs available</div>
                ) : (
                    data.map((line, index) => (
                        <div
                            key={index}
                            style={{margin: 0}}
                            dangerouslySetInnerHTML={{__html: ansiHTML(line)}}
                        />
                    ))
                )}
            </div>
        </div>
    );
};

export default LogsPage;